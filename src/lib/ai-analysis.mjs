import { buildBusinessContext, calculateCorrelations, detectOutliers, formatMetricValue, toFiniteNumber } from './analysis-core.mjs'

const normalize = (value) => String(value).toLocaleLowerCase()
const columnPattern = (column) => new RegExp(`\\b${String(column).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')

function mentionedColumns(context, question) {
  return context.columnNames.filter((column) => columnPattern(column).test(question))
}

function findMeasure(context, question) {
  const mentioned = mentionedColumns(context, question)
    .map((column) => context.numericStats.find((stat) => stat.column === column))
    .filter(Boolean)
  if (mentioned.length === 1) return { value: mentioned[0], ambiguous: false }
  if (mentioned.length > 1) return { value: null, ambiguous: true }
  return { value: null, ambiguous: context.numericStats.length > 1 }
}

function findDimension(context, question) {
  const mentioned = mentionedColumns(context, question)
    .filter((column) => context.fieldProfiles.find((field) => field.column === column)?.type === 'categorical')
  if (mentioned.length === 1) return { value: mentioned[0], ambiguous: false }
  if (mentioned.length > 1) return { value: null, ambiguous: true }
  return { value: null, ambiguous: false }
}

function sourceLine(fileName, columns) {
  return `Source: ${fileName}; fields used: ${columns.join(', ')}.`
}

function abstain(fileName, columns, reason) {
  return {
    kind: 'abstain',
    answer: `### Cannot determine this from the dataset\n\n${reason}\n\n${sourceLine(fileName, columns.length ? columns : ['available calculated summaries'])}`,
    evidence: { columns, calculation: 'No supported deterministic calculation matched the question.' },
  }
}

export function answerDeterministically({ rows, context, question, fileName }) {
  const text = normalize(question).trim()
  const measureMatch = findMeasure(context, question)
  const dimensionMatch = findDimension(context, question)
  const measure = measureMatch.value
  const dimension = dimensionMatch.value
  const mentioned = mentionedColumns(context, question)
  const trendCandidates = context.monthlyTrends.filter((trend) => {
    const measureMatches = !measure || trend.measure === measure.column
    const dateMatches = !mentioned.some((column) => context.fieldProfiles.find((field) => field.column === column)?.type === 'date') || mentioned.includes(trend.dateColumn)
    return measureMatches && dateMatches
  })
  const dateTrend = trendCandidates.length === 1 ? trendCandidates[0] : null

  const averageRequested = /\b(average|mean|avg)\b/.test(text)
  const filterClause = question.match(/^(.+?)\s+where\s+([^=]+?)\s*=\s*(?:"([^"]+)"|'([^']+)'|([\p{L}\p{N}_-]+))\s*[?.]?$/iu)
  if (/\bwhere\b/.test(text)) {
    const [, baseQuestion, field, doubleQuoted, singleQuoted, bareValue] = filterClause ?? []
    const column = context.columnNames.find((name) => normalize(name) === normalize(field?.trim()))
    const metric = baseQuestion?.match(/^(?:what is (?:the )?|show |calculate )?(total|sum|average|mean|avg|minimum|min|maximum|max)\s+(.+)$/i)
    const stat = context.numericStats.find((candidate) => normalize(candidate.column) === normalize(metric?.[2]?.trim()))
    if (!rows || !column || !stat) return abstain(fileName, mentioned, 'Use an exact numeric field and one equality filter, for example: total Sales where Region = "East".')
    const filterValue = doubleQuoted ?? singleQuoted ?? bareValue
    const matched = rows.filter((row) => row[column] != null && normalize(String(row[column]).trim()) === normalize(filterValue))
    const operation = metric[1].toLowerCase()
    let count = 0
    let sum = 0
    let min = Infinity
    let max = -Infinity
    for (const row of matched) {
      const value = toFiniteNumber(row[stat.column])
      if (value === null) continue
      count += 1
      sum += value
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
    const columns = [...new Set([stat.column, column])]
    if (!count) return abstain(fileName, columns, 'The filter has no matching valid numeric observations.')
    const key = /^(average|mean|avg)$/.test(operation) ? 'average' : operation.startsWith('min') ? 'minimum' : operation.startsWith('max') ? 'maximum' : 'sum'
    const value = { average: sum / count, minimum: min, maximum: max, sum }[key]
    if (!Number.isFinite(value)) return abstain(fileName, columns, 'The calculation exceeds the supported numeric range.')
    return {
      kind: 'answer',
      answer: `### Calculated facts\n\nThe ${key} of **${stat.column}** is **${formatMetricValue(value)}** over ${count} valid rows filtered by ${column} = ${filterValue}.\n\n${sourceLine(fileName, columns)}`,
      evidence: { columns, values: { [key]: value, count }, filters: [{ column, operator: 'equals', value: filterValue, matchedRows: matched.length }], calculation: 'Exact equality on a single field, ignoring case and surrounding whitespace.' },
    }
  }
  if (/\b(excluding|except|only|conditional|subset|top \d+|bottom \d+|ignoring|after removing)\b/.test(text) || (/\bin\s+(?!usd\b)[\p{L}\p{N}_-]+\s*[?.]?$/iu.test(text) && /\b(total|sum|average|mean|minimum|maximum)\b/.test(text))) {
    return abstain(fileName, mentioned, 'Specify a supported equality filter using where Field = "Value", or ask for an unfiltered calculation.')
  }
  if (!text) return abstain(fileName, [], 'Ask a question about a field, group, metric, trend, missing value, outlier, or correlation.')
  if (/\b(weather|tomorrow|what should i know|and what is the average)\b/.test(text)) {
    return abstain(fileName, [], 'The question is ambiguous or asks for information that is not present in the dataset.')
  }
  if (/\b(cause|caused|causal|why did|why does)\b/.test(text)) {
    return abstain(fileName, measure ? [measure.column] : [], 'This dataset can show associations and calculated comparisons, but it does not establish causation.')
  }
  if (/\b(lifetime value|forecast|predict|customer.*most profitable|profitability ranking)\b/.test(text)) {
    return abstain(fileName, [], 'The requested business concept is not represented by a supported calculation in the available evidence.')
  }
  if (/\b(missing|null|blank|complete|completeness)\b/.test(text)) {
    const fields = context.fieldProfiles.filter((field) => field.missing > 0).sort((a, b) => b.missing - a.missing)
    if (!fields.length) return { kind: 'answer', answer: `### Calculated facts\n\nNo blank values were detected across ${context.columns} columns and ${context.rows.toLocaleString()} rows.\n\n${sourceLine(fileName, context.columnNames)}`, evidence: { columns: context.columnNames, values: { missing: {} }, calculation: 'Missing cells counted across the union of dataset columns.' } }
    const details = fields.slice(0, 10).map((field) => `- **${field.column}:** ${field.missing.toLocaleString()} missing (${(field.missingRate * 100).toFixed(2)}% of rows)`).join('\n')
    return { kind: 'answer', answer: `### Calculated facts\n\n${details}\n\nThe completeness score is ${context.qualityScore.toFixed(2)}%; blank cells are excluded from numeric calculations.\n\n${sourceLine(fileName, fields.map((field) => field.column))}`, evidence: { columns: fields.map((field) => field.column), values: { missing: Object.fromEntries(fields.map((field) => [field.column, field.missing])) }, calculation: 'Missing count divided by row count for each field.' } }
  }
  if (/\b(outlier|outliers|anomal)\b/.test(text)) {
    if (!measure && (measureMatch.ambiguous || mentioned.length)) return abstain(fileName, mentioned, 'Name one numeric field for outlier analysis.')
    if (measure && measure.count < 4) return abstain(fileName, [measure.column], 'IQR outlier screening requires at least four valid values.')
    const outliers = measure && rows ? [detectOutliers(rows, measure.column)].filter((item) => item.count)
      : measure ? context.outlierSummary.filter((item) => item.column === measure.column) : context.outlierSummary
    if (!outliers.length) {
      const columns = measure ? [measure.column] : context.numericStats.map((stat) => stat.column)
      return { kind: 'answer', answer: `### Calculated facts\n\nNo IQR outliers were detected in the eligible numeric fields.\n\n${sourceLine(fileName, columns)}`, evidence: { columns, values: { outliers: Object.fromEntries(columns.map((column) => [column, 0])) }, calculation: '1.5 × IQR fences on valid numeric values.' } }
    }
    const details = outliers.map((item) => `- **${item.column}:** ${item.count} value(s), using fences ${formatMetricValue(item.lowerFence)} to ${formatMetricValue(item.upperFence)}`).join('\n')
    return { kind: 'answer', answer: `### Calculated facts\n\n${details}\n\nThese are review flags, not proof that the observations are errors.\n\n${sourceLine(fileName, outliers.map((item) => item.column))}`, evidence: { columns: outliers.map((item) => item.column), values: { outliers: Object.fromEntries(outliers.map((item) => [item.column, item.count])) }, calculation: '1.5 × IQR fences on valid numeric values.' } }
  }
  if (/\b(correlation|correlate|relationship)\b/.test(text)) {
    const numericFields = mentioned.filter((column) => context.numericStats.some((item) => item.column === column))
    const relationship = numericFields.length === 2 && (rows
      ? calculateCorrelations(rows, numericFields)[0]
      : context.correlations.find((item) => numericFields.includes(item.x) && numericFields.includes(item.y)))
    if (!relationship) return abstain(fileName, [], 'At least two varying numeric fields with three paired valid values are required.')
    return { kind: 'answer', answer: `### Calculated facts\n\nThe Pearson correlation between **${relationship.x}** and **${relationship.y}** is **${relationship.correlation.toFixed(2)}** (${relationship.strength}), based on ${relationship.pairedRows} paired rows.\n\nCorrelation describes association and does not establish causation.\n\n${sourceLine(fileName, [relationship.x, relationship.y])}`, evidence: { columns: [relationship.x, relationship.y], values: { correlation: relationship.correlation, pairedRows: relationship.pairedRows }, calculation: `Pearson correlation over ${relationship.pairedRows} paired valid numeric rows.` } }
  }
  if (/\b(month|monthly|trend|over time|date)\b/.test(text)) {
    if (measureMatch.ambiguous || dimensionMatch.ambiguous) return abstain(fileName, mentioned, 'Name exactly one measure and one date field for the trend.')
    const byClause = text.match(/\bby\s+(.+?)(?:[?.]|$)/)?.[1]?.trim()
    const dateColumns = context.fieldProfiles.filter((field) => field.type === 'date').map((field) => normalize(field.column))
    if (byClause && !dateColumns.includes(normalize(byClause))) return abstain(fileName, mentioned, 'The requested date field was not found in the dataset.')
    if (!measure || !dateTrend) return abstain(fileName, mentioned, 'Name one measure and one date field for a trend, and ensure the dataset contains at least two valid months.')
    if (/\b(?:since|before|after|for \d{4}|last \d+)\b/.test(text)) return abstain(fileName, mentioned, 'Monthly trends use the available saved dates. Apply a date filter in the dashboard to inspect a narrower period.')
    if (averageRequested || /\b(minimum|maximum|median|weekly|daily|quarterly)\b/.test(text)) return abstain(fileName, mentioned, 'Monthly trend answers currently support totals.')
    const months = dateTrend.months.map((item) => `- **${item.month}:** ${formatMetricValue(item.total)} (${item.count} valid rows)`).join('\n')
    return { kind: 'answer', answer: `### Calculated facts\n\n${dateTrend.measure} totals by month:\n${months}\n\n${sourceLine(fileName, [dateTrend.dateColumn, dateTrend.measure])}`, evidence: { columns: [dateTrend.dateColumn, dateTrend.measure], values: { monthly: Object.fromEntries(dateTrend.months.map((item) => [item.month, item.total])) }, calculation: 'UTC calendar-month totals over valid date and numeric values.' } }
  }
  if ((measureMatch.ambiguous && /\b(average|mean|avg|minimum|min|lowest|smallest|maximum|max|highest|largest|total|sum|compare|by)\b/.test(text)) || dimensionMatch.ambiguous) {
    return abstain(fileName, mentioned, 'The question references more than one possible field. Name exactly one measure and, when needed, one grouping field.')
  }
  if (!measure && /\b(average|mean|avg|minimum|min|lowest|smallest|maximum|max|highest|largest|total|sum)\b/.test(text)) {
    return abstain(fileName, mentioned, 'The requested numeric measure was not found or does not contain enough valid numeric values.')
  }
  const groupingClause = text.match(/\bby\s+(.+?)(?:[?.]|$)/)?.[1]?.trim()
  if (groupingClause && (!dimension || groupingClause !== normalize(dimension))) {
    return abstain(fileName, mentioned, 'Name one exact categorical grouping field.')
  }
  if (measure && dimension && /\b(highest|lowest|top|bottom|best|worst|compare|by)\b/.test(text)) {
    if (/\b(minimum|maximum|median|count)\b/.test(text)) return abstain(fileName, mentioned, 'Grouped comparisons support sums and averages.')
    let groups = context.groupedInsights.find((item) => item.dimension === dimension && item.measure === measure.column)?.groups ?? []
    if (rows) {
      const byLabel = new Map()
      for (const row of rows) {
        const label = row[dimension] == null || String(row[dimension]).trim() === '' ? '(Missing)' : String(row[dimension]).trim()
        const value = toFiniteNumber(row[measure.column])
        if (value === null) continue
        const group = byLabel.get(label) ?? { label, total: 0, count: 0 }
        group.total += value
        group.count += 1
        byLabel.set(label, group)
      }
      groups = [...byLabel.values()].map((group) => ({ ...group, average: group.total / group.count }))
    }
    const operation = averageRequested ? 'average' : 'total'
    const low = /\b(lowest|bottom|worst)\b/.test(text)
    const ranked = /\b(highest|lowest|top|bottom|best|worst)\b/.test(text)
    const ordered = [...groups].sort((a, b) => (low ? a[operation] - b[operation] : b[operation] - a[operation]) || a.label.localeCompare(b.label))
    if (!ordered.length || ordered.some((item) => !Number.isFinite(item[operation]))) return abstain(fileName, mentioned, 'No usable grouped calculation was found.')
    if (!rows && averageRequested) return abstain(fileName, mentioned, 'Grouped averages require the underlying rows.')
    const visible = ordered.slice(0, 10)
    const selected = visible[0]
    const columns = [dimension, measure.column]
    return {
      kind: 'answer',
      answer: [
        '### Calculated facts',
        ranked ? `**${selected.label}** has the ${low ? 'lowest' : 'highest'} ${operation} ${measure.column}: **${formatMetricValue(selected[operation])}** (${selected.count} valid rows).`
          : `${operation === 'average' ? 'Average' : 'Total'} ${measure.column} by ${dimension} (showing ${visible.length} of ${ordered.length} groups):\n${visible.map((group) => `- ${group.label}: ${formatMetricValue(group[operation])} (${group.count} valid rows)`).join('\n')}`,
        sourceLine(fileName, columns),
      ].join('\n\n'),
      evidence: {
        columns,
        values: {
          groups: Object.fromEntries(visible.map((group) => [group.label, group[operation]])),
          groupCounts: Object.fromEntries(visible.map((group) => [group.label, group.count])),
          groupCount: ordered.length,
          ...(ranked && { selected: selected.label, [averageRequested ? 'selectedAverage' : 'selectedTotal']: selected[operation] }),
        },
        calculation: `Grouped ${measure.column} ${operation === 'average' ? 'averages' : 'totals'} by ${dimension}. Ties use label order.`,
      },
    }
  }
  if (dimension && /\b(total|sum|average|mean|avg|maximum|minimum)\b/.test(text)) {
    return abstain(fileName, mentioned, 'Use by Field for a group comparison or where Field = "Value" for an equality filter.')
  }
  if (measure && averageRequested) {
    if (!Number.isFinite(measure.average)) return abstain(fileName, [measure.column], 'The calculation exceeds the supported numeric range.')
    return { kind: 'answer', answer: `### Calculated facts\n\nThe average **${measure.column}** is **${formatMetricValue(measure.average)}**, based on ${measure.count} valid numeric values.\n\n${sourceLine(fileName, [measure.column])}`, evidence: { columns: [measure.column], values: { average: measure.average, count: measure.count }, calculation: `Sum divided by ${measure.count} valid numeric values.` } }
  }
  if (measure && /\b(minimum|min|lowest|smallest|maximum|max|highest|largest)\b/.test(text) && !dimension) {
    const isMaximum = /\b(maximum|max|highest|largest)\b/.test(text)
    const value = isMaximum ? measure.maximum : measure.minimum
    const label = isMaximum ? 'maximum' : 'minimum'
    return { kind: 'answer', answer: `### Calculated facts\n\nThe ${label} **${measure.column}** is **${formatMetricValue(value)}**, based on ${measure.count} valid numeric values.\n\n${sourceLine(fileName, [measure.column])}`, evidence: { columns: [measure.column], values: { [label]: value, count: measure.count }, calculation: `${label} over valid numeric values.` } }
  }
  if (measure && /\b(total|sum)\b/.test(text) && !dimension) {
    if (!Number.isFinite(measure.sum)) return abstain(fileName, [measure.column], 'The calculation exceeds the supported numeric range.')
    return { kind: 'answer', answer: `### Calculated facts\n\nThe total **${measure.column}** is **${formatMetricValue(measure.sum)}**, based on ${measure.count} valid numeric values.\n\n${sourceLine(fileName, [measure.column])}`, evidence: { columns: [measure.column], values: { sum: measure.sum, count: measure.count }, calculation: 'Sum of valid numeric values in the source units. Blanks and invalid values are excluded, and no currency conversion is applied.' } }
  }
  const referenced = context.columnNames.filter((column) => text.includes(normalize(column)))
  return { kind: 'needs-ai', evidence: { columns: referenced, calculation: 'No exact deterministic calculation matched; Gemini may provide a role-aware interpretation using bounded context.' } }
}

export function buildDeterministicContext(rows, typeOverrides = {}) {
  return buildBusinessContext(rows, typeOverrides)
}
