const decimalPattern = /^[+-]?(?:\d+(\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const missingValue = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '')

export function toFiniteNumber(value) {
  if (missingValue(value) || typeof value === 'boolean') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null

  let normalized = value.trim()
  if (!normalized) return null
  if (decimalPattern.test(normalized)) {
    const parsed = Number(normalized)
    return Number.isFinite(parsed) ? parsed : null
  }
  const accountingNegative = /^\(.*\)$/.test(normalized)
  if (accountingNegative) normalized = normalized.slice(1, -1).trim()
  normalized = normalized.replace(/[$£€₹]/g, '').trim()
  if (/\s/.test(normalized)) {
    const westernSpaceGrouping = /^[+-]?\d{1,3}(?:\s\d{3})+(\.\d+)?%?$/.test(normalized)
    const indianSpaceGrouping = /^[+-]?\d{1,2}(?:\s\d{2})+\s\d{3}(\.\d+)?%?$/.test(normalized)
    if (!westernSpaceGrouping && !indianSpaceGrouping) return null
    normalized = normalized.replace(/\s/g, '')
  }
  const isPercent = normalized.endsWith('%')
  if (isPercent) normalized = normalized.slice(0, -1)
  // Accept ordinary decimals and correctly grouped thousands separators only.
  // Ambiguous locale values such as "1,2" are rejected instead of silently becoming 12.
  if (normalized.includes(',')) {
    const westernGrouping = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)
    const indianGrouping = /^[+-]?\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(normalized)
    if (!westernGrouping && !indianGrouping) return null
    normalized = normalized.replace(/,/g, '')
  }
  if (!decimalPattern.test(normalized)) return null
  let parsed = Number(normalized)
  if (accountingNegative) parsed = -Math.abs(parsed)
  return Number.isFinite(parsed) ? parsed : null
}

export function formatMetricValue(value) {
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('en-US', { notation: Math.abs(value) >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 2 }).format(value)
}

const identifierPattern = /(^|[ _-])(id|code|zip|postal|ssn|phone)(s)?($|[ _-])/i
const namedIdentifierPattern = /\b(order|customer|account|invoice|product|employee|transaction|tracking|reference)\s*(number|no\.?|key)\s*$/i
const dateNamePattern = /date|time|month|year|day|ordered|shipped/i

export function isLikelyIdentifier(column) {
  const name = String(column).trim()
  return identifierPattern.test(name) || namedIdentifierPattern.test(name) || /^(id|uuid|guid|record key)$/i.test(name)
}

export function parseDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value
  if (typeof value === 'number' && value > 20_000 && value < 100_000) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86_400_000)
    return Number.isNaN(date.getTime()) ? null : date
  }
  if (typeof value !== 'string' || !value.trim()) return null
  const text = value.trim()
  // Avoid Date.parse interpreting plain numeric identifiers as dates.
  const numericDate = /^\d{1,4}[./-]\d{1,2}(?:[./-]\d{1,4})?(?:[T\s].*)?$/.test(text)
  const namedMonth = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(text)
  if (decimalPattern.test(text) || (!numericDate && (!namedMonth || !/\d/.test(text)))) return null
  const isoDay = text.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s]|$)/)?.[1]
  if (isoDay) {
    const date = new Date(isoDay)
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== isoDay) return null
  }
  const explicitZone = /(?:[zZ]|[T\s]\d{1,2}:\d{2}.*[+-]\d{2}:?\d{2}|\b(?:GMT|UTC)\b)$/i.test(text)
  const isoTime = /^\d{4}-\d{2}-\d{2}T/.test(text)
  const parsed = new Date(isoDay === text || explicitZone ? text : text + (isoTime ? 'Z' : ' UTC'))
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function sampleValues(values, limit = 200) {
  if (values.length <= limit) return values
  const result = []
  const step = (values.length - 1) / (limit - 1)
  for (let index = 0; index < limit; index += 1) result.push(values[Math.round(index * step)])
  return result
}

export function isDateColumn(column, rows) {
  if (isLikelyIdentifier(column)) return false
  const nonEmpty = sampleValues(rows.map((row) => row[column]).filter((value) => !missingValue(value)))
  if (!nonEmpty.length) return false
  const parsedRatio = nonEmpty.filter((value) => parseDate(value) !== null).length / nonEmpty.length
  if (dateNamePattern.test(column)) return parsedRatio >= 0.7
  const textLike = nonEmpty.filter((value) => typeof value === 'string' || value instanceof Date)
  return textLike.length >= 3 && textLike.filter((value) => parseDate(value) !== null).length / textLike.length >= 0.85
}

/** Flag likely event-date ordering violations when column names imply a before/after relationship. */
export function detectDateOrderIssues(rows, earlierColumn, laterColumn) {
  const safeRows = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) : []
  if (!earlierColumn || !laterColumn || earlierColumn === laterColumn) return { earlierColumn, laterColumn, comparedRows: 0, violationRows: 0, examples: [] }
  let comparedRows = 0
  let violationRows = 0
  const examples = []
  for (let index = 0; index < safeRows.length; index += 1) {
    const earlier = parseDate(safeRows[index][earlierColumn])
    const later = parseDate(safeRows[index][laterColumn])
    if (!earlier || !later) continue
    comparedRows += 1
    if (later.getTime() < earlier.getTime()) {
      violationRows += 1
      if (examples.length < 5) examples.push({ rowNumber: index + 2, earlier: earlier.toISOString(), later: later.toISOString() })
    }
  }
  return { earlierColumn, laterColumn, comparedRows, violationRows, examples }
}

function getColumns(rows) {
  const columns = []
  const seen = new Set()
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) { seen.add(key); columns.push(key) }
    }
  }
  return columns
}

export function analyzeRows(rows, typeOverrides = {}) {
  const safeRows = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) : []
  const columns = getColumns(safeRows)
  const numericStats = []
  for (const column of columns) {
    const override = typeOverrides[column]
    if (override === 'categorical' || override === 'date') continue
    if (override !== 'numeric' && (isLikelyIdentifier(column) || isDateColumn(column, safeRows))) continue
    const values = safeRows.map((row) => row[column]).filter((value) => !missingValue(value))
    if (!values.length) continue
    const present = values.map(toFiniteNumber).filter((value) => value !== null)
    // Do not turn a mostly textual category into a numeric measure just because some labels look numeric.
    if (!present.length || (override !== 'numeric' && present.length / values.length < 0.7)) continue
    let sum = 0
    let minimum = Infinity
    let maximum = -Infinity
    for (const value of present) {
      sum += value
      if (value < minimum) minimum = value
      if (value > maximum) maximum = value
    }
    const sorted = [...present].sort((a, b) => a - b)
    const mean = sum / present.length
    const variance = present.reduce((total, value) => total + (value - mean) ** 2, 0) / present.length
    const frequencies = new Map()
    for (const value of present) frequencies.set(value, (frequencies.get(value) ?? 0) + 1)
    let mode = null
    let modeCount = 0
    for (const [value, count] of frequencies) {
      if (count > modeCount) { mode = value; modeCount = count }
    }
    numericStats.push({
      column,
      average: mean,
      median: quantile(sorted, 0.5),
      q1: quantile(sorted, 0.25),
      q3: quantile(sorted, 0.75),
      standardDeviation: Math.sqrt(variance),
      variance,
      mode,
      count: present.length,
      minimum,
      maximum,
      sum,
      missing: safeRows.length - values.length,
      invalid: values.length - present.length,
      ...calculateShape(present),
    })
  }
  numericStats.sort((left, right) => Math.abs(right.sum) - Math.abs(left.sum))
  const missingCells = safeRows.reduce((total, row) => total + columns.filter((column) => missingValue(row[column])).length, 0)
  const totalCells = safeRows.length * columns.length
  // Keep two decimal places so a small number of blanks cannot misleadingly display as 100% complete.
  const qualityScore = totalCells ? Math.round((1 - missingCells / totalCells) * 10_000) / 100 : 0
  return { rows: safeRows.length, columns, numericStats, missingCells, qualityScore }
}

export function metricsForRole(analysis, role) {
  const limit = role === 'Executive' ? 3 : role === 'Manager' ? 5 : role === 'Analyst' ? analysis.numericStats.length : 4
  return analysis.numericStats.slice(0, limit).map((stat) => ({
    label: stat.column,
    value: formatMetricValue(stat.sum),
    change: `${stat.count.toLocaleString()} valid values`,
    trend: 'neutral',
    note: `average ${formatMetricValue(stat.average)} · range ${formatMetricValue(stat.minimum)}–${formatMetricValue(stat.maximum)}${stat.invalid ? ` · ${stat.invalid} non-numeric values excluded` : ''}`, 
  }))
}

export function rolePrompt(role) {
  return {
    Executive: 'Give a short decision brief: lead with business impact, risk or opportunity, and one recommended decision. Avoid technical detail.',
    Manager: 'Give an operational brief: explain drivers, compare relevant groups or categories, identify exceptions, and suggest concrete team actions.',
    Analyst: 'Give a detailed analytical answer: name fields used, show calculations, describe patterns, missing data, and limitations so the conclusion can be reproduced.',
    Employee: 'Give a practical work brief: explain what changed, why it matters to day-to-day work, and list clear next steps in plain language.',
  }[role] ?? 'Give a concise business answer.'
}

export function aggregateRows(rows, labelColumn, valueColumn, groupColumn = '', aggregation = 'sum', weighting = null) {
  if (!labelColumn || !valueColumn || labelColumn === valueColumn) return []
  const effectiveGroupColumn = groupColumn && groupColumn !== valueColumn ? groupColumn : ''
  const grouped = new Map()
  for (const row of rows) {
    const weight = weighting ? toFiniteNumber(row[weighting.denominator]) : 1
    const rawValue = toFiniteNumber(row[weighting?.numerator ?? valueColumn])
    if (rawValue === null || weight === null || weight <= 0) continue
    const group = effectiveGroupColumn ? (missingValue(row[effectiveGroupColumn]) ? 'Unlabelled' : String(row[effectiveGroupColumn])) : ''
    const label = missingValue(row[labelColumn]) ? 'Unlabelled' : String(row[labelColumn])
    const key = JSON.stringify([group, label])
    const current = grouped.get(key) ?? { label, value: 0, group, count: 0, weight: 0 }
    current.value += rawValue
    current.count += 1
    current.weight += weight
    grouped.set(key, current)
  }
  return Array.from(grouped.values()).map((item) => ({
    [labelColumn]: item.label,
    [valueColumn]: aggregation === 'average' ? item.value / item.weight : item.value,
    ...(effectiveGroupColumn ? { [effectiveGroupColumn]: item.group } : {}),
  }))
}

export function buildHistogram(rows, column, binCount = 10) {
  const values = rows.map((row) => toFiniteNumber(row[column])).filter((value) => value !== null)
  if (!values.length) return []
  let minimum = Infinity
  let maximum = -Infinity
  for (const value of values) { minimum = Math.min(minimum, value); maximum = Math.max(maximum, value) }
  if (minimum === maximum) return [{ label: String(minimum), value: values.length }]
  const count = Math.max(2, Math.min(30, Math.floor(binCount)))
  const width = (maximum - minimum) / count
  const bins = Array.from({ length: count }, (_, index) => ({
    label: `${formatMetricValue(minimum + index * width)}–${formatMetricValue(index === count - 1 ? maximum : minimum + (index + 1) * width)}`,
    value: 0,
  }))
  for (const value of values) {
    const index = Math.min(count - 1, Math.floor((value - minimum) / width))
    bins[index].value += 1
  }
  return bins.filter((bin) => bin.value > 0)
}

function round(value) { return Math.round((value + Number.EPSILON) * 100) / 100 }

function finiteMean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

function calculateShape(values) {
  if (values.length < 3) return { skewness: null, kurtosis: null }
  const mean = finiteMean(values)
  const deviations = values.map((value) => value - mean)
  const variance = deviations.reduce((sum, value) => sum + value ** 2, 0) / values.length
  if (!variance) return { skewness: 0, kurtosis: 0 }
  const standardDeviation = Math.sqrt(variance)
  const skewness = deviations.reduce((sum, value) => sum + (value / standardDeviation) ** 3, 0) / values.length
  const kurtosis = deviations.reduce((sum, value) => sum + (value / standardDeviation) ** 4, 0) / values.length - 3
  return { skewness: round(skewness), kurtosis: round(kurtosis) }
}

export function calculateMissingPatterns(rows) {
  const safeRows = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) : []
  const columns = getColumns(safeRows)
  const patterns = new Map()
  for (const row of safeRows) {
    const pattern = columns.map((column) => missingValue(row[column]) ? '1' : '0').join('')
    patterns.set(pattern, (patterns.get(pattern) ?? 0) + 1)
  }
  return [...patterns.entries()].sort((left, right) => right[1] - left[1]).slice(0, 20).map(([pattern, count]) => ({ pattern, count, percentage: safeRows.length ? round(count / safeRows.length) : 0 }))
}

export function calculateCategoricalSummary(rows, column, limit = 10) {
  const counts = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue
    const value = missingValue(row[column]) ? '(Missing)' : String(row[column])
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return [...counts.entries()].sort((left, right) => right[1] - left[1]).slice(0, Math.max(1, Math.min(50, limit))).map(([label, count]) => ({ label, count }))
}


function quantile(sortedValues, probability) {
  if (!sortedValues.length) return null
  const position = (sortedValues.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return sortedValues[lower]
  return sortedValues[lower] + (sortedValues[upper] - sortedValues[lower]) * (position - lower)
}

function stableValue(value) {
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort((a, b) => a.localeCompare(b)).map((key) => [key, stableValue(value[key])]))
  return value === undefined ? null : value
}

function canonicalRow(row, columns) {
  return JSON.stringify(columns.map((column) => Object.hasOwn(row, column) ? [1, stableValue(row[column])] : [0]))
}

export function countDuplicateRows(rows) {
  const safeRows = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) : []
  const columns = getColumns(safeRows).sort((a, b) => a.localeCompare(b))
  const seen = new Set()
  let duplicateRows = 0
  for (const row of safeRows) {
    const signature = canonicalRow(row, columns)
    if (seen.has(signature)) duplicateRows += 1
    else seen.add(signature)
  }
  return duplicateRows
}

/** Count repeated, complete business-key combinations. Rows missing any selected key are reported separately and excluded from duplicate counts. */
export function countDuplicateKeys(rows, keyColumns) {
  const safeRows = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) : []
  const selected = [...new Set((Array.isArray(keyColumns) ? keyColumns : []).map((key) => String(key).trim()).filter(Boolean))]
  if (!selected.length) return { keyColumns: [], duplicateRows: 0, missingKeyRows: 0, examples: [] }
  const seen = new Set()
  const duplicateExamples = new Map()
  let duplicateRows = 0
  let missingKeyRows = 0
  for (const row of safeRows) {
    const values = selected.map((column) => row[column])
    if (values.some(missingValue)) { missingKeyRows += 1; continue }
    const signature = JSON.stringify(values.map((value) => typeof value === 'string' ? value.trim().toLocaleLowerCase() : stableValue(value)))
    if (seen.has(signature)) {
      duplicateRows += 1
      if (!duplicateExamples.has(signature)) duplicateExamples.set(signature, Object.fromEntries(selected.map((column, index) => [column, values[index]])))
    } else seen.add(signature)
  }
  return { keyColumns: selected, duplicateRows, missingKeyRows, examples: [...duplicateExamples.values()].slice(0, 5) }
}

export function detectOutliers(rows, column) {
  const values = rows.map((row) => toFiniteNumber(row[column])).filter((value) => value !== null).sort((a, b) => a - b)
  if (values.length < 4) return { column, count: 0, lowerFence: null, upperFence: null, values: [] }
  const q1 = quantile(values, 0.25)
  const q3 = quantile(values, 0.75)
  const iqr = q3 - q1
  const lowerFence = q1 - 1.5 * iqr
  const upperFence = q3 + 1.5 * iqr
  const outliers = values.filter((value) => value < lowerFence || value > upperFence)
  return { column, count: outliers.length, lowerFence: round(lowerFence), upperFence: round(upperFence), values: [...new Set(outliers)].slice(0, 10).map(round) }
}

export function calculateCorrelations(rows, columns) {
  const pairs = []
  const selectedColumns = columns.slice(0, 12)
  const parsed = selectedColumns.map((column) => Float64Array.from(rows, (row) => toFiniteNumber(row[column]) ?? NaN))
  for (let i = 0; i < selectedColumns.length; i += 1) {
    for (let j = i + 1; j < selectedColumns.length; j += 1) {
      const xColumn = selectedColumns[i]
      const yColumn = selectedColumns[j]
      const xs = parsed[i]
      const ys = parsed[j]
      let pairedRows = 0
      let sumX = 0
      let sumY = 0
      for (let k = 0; k < xs.length; k += 1) {
        const x = xs[k]
        const y = ys[k]
        if (Number.isNaN(x) || Number.isNaN(y)) continue
        pairedRows += 1
        sumX += x
        sumY += y
      }
      if (pairedRows < 3) continue
      const meanX = sumX / pairedRows
      const meanY = sumY / pairedRows
      let covariance = 0
      let varianceX = 0
      let varianceY = 0
      for (let k = 0; k < xs.length; k += 1) {
        if (Number.isNaN(xs[k]) || Number.isNaN(ys[k])) continue
        const x = xs[k] - meanX
        const y = ys[k] - meanY
        covariance += x * y
        varianceX += x ** 2
        varianceY += y ** 2
      }
      const denominator = Math.sqrt(varianceX) * Math.sqrt(varianceY)
      if (!denominator || !Number.isFinite(denominator)) continue
      const correlation = Math.max(-1, Math.min(1, covariance / denominator))
      pairs.push({ x: xColumn, y: yColumn, correlation: round(correlation), pairedRows, strength: Math.abs(correlation) >= 0.7 ? 'strong' : Math.abs(correlation) >= 0.4 ? 'moderate' : 'weak' })
    }
  }
  return pairs.sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation)).slice(0, 20)
}


export function buildBusinessContext(rows, typeOverrides = {}) {
  const analysis = analyzeRows(rows, typeOverrides)
  const safeRows = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) : []
  const columns = analysis.columns
  const dateColumns = columns.filter((column) => typeOverrides[column] === 'date' || (typeOverrides[column] !== 'numeric' && typeOverrides[column] !== 'categorical' && isDateColumn(column, safeRows)))
  const earlierDateColumns = dateColumns.filter((column) => /\b(order|purchase|created|start|submit|booked|received)\b/i.test(column))
  const laterDateColumns = dateColumns.filter((column) => /\b(ship|delivery|delivered|end|closed|completed|fulfilled)\b/i.test(column))
  const dateOrderIssues = earlierDateColumns.flatMap((earlierColumn) => laterDateColumns
    .filter((laterColumn) => laterColumn !== earlierColumn)
    .map((laterColumn) => detectDateOrderIssues(safeRows, earlierColumn, laterColumn)))
    .filter((item) => item.comparedRows > 0)
  const numericNames = new Set(analysis.numericStats.map((stat) => stat.column))
  const fieldProfiles = columns.map((column) => {
    const values = safeRows.map((row) => row[column]).filter((value) => !missingValue(value))
    const missing = safeRows.length - values.length
    const missingRate = safeRows.length ? round(missing / safeRows.length) : 0
    const uniqueValues = new Set(values.map((value) => typeof value === 'object' ? JSON.stringify(stableValue(value)) : String(value))).size
    const numericValid = values.filter((value) => toFiniteNumber(value) !== null).length
    const dateValid = values.filter((value) => parseDate(value) !== null).length
    const numericParseRate = values.length ? round(numericValid / values.length) : 0
    const dateParseRate = values.length ? round(dateValid / values.length) : 0
    const type = ['numeric', 'date', 'categorical'].includes(typeOverrides[column]) ? typeOverrides[column] : numericNames.has(column) ? 'numeric' : dateColumns.includes(column) ? 'date' : 'categorical'
    const overridden = ['numeric', 'date', 'categorical'].includes(typeOverrides[column])
    const uniqueRate = safeRows.length ? uniqueValues / safeRows.length : 0
    const constant = uniqueValues === 1 && values.length > 0
    const nearConstant = uniqueValues > 1 && uniqueRate <= 0.01
    const highCardinality = type === 'categorical' && uniqueRate >= 0.8 && uniqueValues >= 20
    const confidence = overridden ? 'user-set' : type === 'numeric' ? (numericParseRate >= 0.95 ? 'high' : 'medium') : type === 'date' ? (dateParseRate >= 0.95 ? 'high' : 'medium') : (numericParseRate > 0.2 || dateParseRate > 0.2 ? 'low' : 'heuristic')
    const numericUnparsed = values.length - numericValid
    const classificationReason = overridden ? 'Manually overridden for this active dataset.' : type === 'numeric' ? `Parsed ${numericValid} of ${values.length} non-empty values as numbers.` : type === 'date' ? `Parsed ${dateValid} of ${values.length} non-empty values as dates.` : 'Treated as a categorical field by the automatic heuristic.'
    return { column, type, uniqueValues, missing, missingRate, nonEmpty: values.length, numericUnparsed, numericParseRate, dateParseRate, confidence, classificationReason, overridden, constant, nearConstant, highCardinality }
  })
  const businessDimensionPattern = /category|product|region|segment|state|city|country|customer|ship.?mode|channel|department|team|store|brand|type|market|territory/i
  const dimensions = columns.filter((column) => {
    if (numericNames.has(column) || dateColumns.includes(column) || (isLikelyIdentifier(column) && typeOverrides[column] !== 'categorical')) return false
    const uniqueCount = new Set(safeRows.map((row) => missingValue(row[column]) ? '' : String(row[column])).filter(Boolean)).size
    return businessDimensionPattern.test(column) || uniqueCount <= Math.max(100, Math.ceil(safeRows.length * 0.5))
  })
  const measures = analysis.numericStats
  const duplicateRows = countDuplicateRows(safeRows)
  const outlierSummary = measures.slice(0, 20).map((measure) => detectOutliers(safeRows, measure.column)).filter((item) => item.count > 0)
  const correlations = calculateCorrelations(safeRows, measures.map((measure) => measure.column))
  const groupedInsights = []
  for (const dimension of dimensions.slice(0, 12)) {
    for (const measure of measures.slice(0, 8)) {
      const groups = new Map()
      for (const row of safeRows) {
        const label = missingValue(row[dimension]) ? '(Missing)' : String(row[dimension]).slice(0, 100)
        const value = toFiniteNumber(row[measure.column])
        if (value === null) continue
        const current = groups.get(label) ?? { total: 0, count: 0 }
        current.total += value
        current.count += 1
        groups.set(label, current)
      }
      const sorted = [...groups.entries()].map(([label, values]) => ({ label, total: round(values.total), average: round(values.total / values.count), count: values.count }))
      if (sorted.length > 1) {
        const high = [...sorted].sort((a, b) => b.total - a.total).slice(0, 5)
        const low = [...sorted].sort((a, b) => a.total - b.total).slice(0, 5)
        const selected = [...new Map([...high, ...low].map((item) => [item.label, item])).values()]
        groupedInsights.push({ dimension, measure: measure.column, groups: selected })
      }
    }
  }
  const monthlyTrends = []
  for (const dateColumn of dateColumns.slice(0, 3)) {
    const monthKeys = safeRows.map((row) => {
      const date = parseDate(row[dateColumn])
      return date && (String(date.getUTCFullYear()).padStart(4, '0') + '-' + String(date.getUTCMonth() + 1).padStart(2, '0'))
    })
    for (const measure of measures.slice(0, 5)) {
      const months = new Map()
      for (let index = 0; index < safeRows.length; index += 1) {
        const month = monthKeys[index]
        const value = toFiniteNumber(safeRows[index][measure.column])
        if (!month || value === null) continue
        const current = months.get(month) ?? { total: 0, count: 0 }
        current.total += value
        current.count += 1
        months.set(month, current)
      }
      if (months.size > 1) monthlyTrends.push({ dateColumn, measure: measure.column, months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-24).map(([month, values]) => ({ month, total: round(values.total), count: values.count })) })
    }
  }
  const notes = []
  if (!safeRows.length) notes.push('The dataset contains zero data rows. Do not attempt business recommendations.')
  if (!analysis.numericStats.length) notes.push('No usable numeric measures were detected.')
  if (analysis.missingCells) notes.push(`${analysis.missingCells} missing cells exist; calculations exclude blanks.`)
  const flaggedFields = fieldProfiles.filter((field) => field.constant || field.nearConstant || field.highCardinality)
  if (flaggedFields.length) notes.push(`Review low-information or high-cardinality fields: ${flaggedFields.map((field) => field.column).slice(0, 12).join(', ')}.`)
  const ambiguousFields = fieldProfiles.filter((field) => field.confidence === 'low')
  if (ambiguousFields.length) notes.push(`Field typing is ambiguous for: ${ambiguousFields.map((field) => field.column).slice(0, 12).join(', ')}. Review the detected type before relying on calculations.`)
  if (duplicateRows) notes.push(`${duplicateRows} exact duplicate rows detected after normalizing field order; review before summing transaction-level data.`)
  if (outlierSummary.length) notes.push(`Potential IQR outliers detected in ${outlierSummary.map((item) => item.column).join(', ')}. Outliers are review flags, not proof of errors.`)
  if (correlations.length) notes.push('Pearson correlations are descriptive associations only and do not establish causation.')
  for (const item of dateOrderIssues.filter((check) => check.violationRows > 0)) {
    notes.push(`${item.violationRows} row(s) have ${item.laterColumn} earlier than ${item.earlierColumn}; review these date values before relying on elapsed-time or period analysis.`)
  }
  const invalidMeasures = analysis.numericStats.filter((stat) => stat.invalid > 0)
  for (const stat of invalidMeasures.slice(0, 20)) notes.push(`${stat.column}: ${stat.invalid} non-numeric non-empty values were excluded from its numeric calculations.`)
  const salesField = measures.find((stat) => /sales|revenue|turnover/i.test(stat.column))
  const profitField = measures.find((stat) => /profit|income|margin/i.test(stat.column))
  if (salesField) notes.push(`Sales-like measure detected: ${salesField.column}; sum across valid values is ${round(salesField.sum)}.`)
  if (profitField) notes.push(`Profit-like measure detected: ${profitField.column}; sum across valid values is ${round(profitField.sum)}.`)
  return {
    rows: analysis.rows,
    columns: columns.length,
    columnNames: columns,
    missingCells: analysis.missingCells,
    qualityScore: analysis.qualityScore,
    dateOrderIssues,
    duplicateRows,
    outlierSummary,
    correlations,
    numericStats: analysis.numericStats.map((stat) => ({ ...stat, average: round(stat.average), median: round(stat.median), q1: round(stat.q1), q3: round(stat.q3), standardDeviation: round(stat.standardDeviation), sum: round(stat.sum), minimum: round(stat.minimum), maximum: round(stat.maximum) })),
    fieldProfiles,
    groupedInsights,
    monthlyTrends,
    notes,
  }
}
