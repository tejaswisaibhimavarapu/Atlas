import { calculateCorrelations, detectOutliers, parseDate, toFiniteNumber } from './analysis-core.mjs'
import { analyzeSegments } from './segment-analysis.mjs'
import { countRequest, resolveBusinessConcept } from './business-concepts.mjs'
import { calculateMetric, formatSemanticValue as format, pairedMargin, rateComponents, semanticDimensions, semanticMeasures } from './semantic-profile.mjs'

const normalized = (value) => String(value ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim()
const bounded = (value) => String(value).replace(/[\r\n]/g, ' ').slice(0, 120)
const contains = (text, name) => (' ' + text + ' ').includes(' ' + normalized(name) + ' ')
const take = (value, length) => value.slice(0, length)
const fieldTerm = {
  revenue: /\b(?:sales|revenue|turnover|billings)\b/,
  profit: /\b(?:profits?|profitability|earnings)\b/,
  cost: /\b(?:costs?|spend(?:ing)?|expenses?|budget)\b/,
  rate: /\b(?:rates?|percentages?|discounts?)\b/,
  margin: /\b(?:margins?)\b/,
}
const enough = (rows) => Math.max(2, Math.min(20, Math.ceil(rows.length * 0.001)))
const clarify = (reason) => ({ intent: 'clarify', reason, operations: [] })
const metricPlan = (operation) => ({ intent: 'metric', measure: operation.measure, operations: [operation] })

function chooseFields(fields, query, previous) {
  const measures = semanticMeasures(fields)
  const matches = measures.filter(({ column }) => contains(query, column))
    .filter(({ column }, _, all) => !all.some(({ column: other }) => other !== column && contains(normalized(other), column)))
  const previousField = measures.find((field) => field.column === previous?.measure)
  const concepts = Object.entries(fieldTerm).filter(([, pattern]) => pattern.test(query)).map(([role]) => role)
  const clues = concepts.flatMap((role) => measures.filter((field) => field.role === role))
  const primary = matches[0] ?? clues[0] ?? previousField ?? measures[0]
  const categoryFields = fields.filter((field) => field.preferredDimension || ['dimension', 'identifier', 'entity', 'high-cardinality', 'boolean'].includes(field.role))
  const mentions = (name) => {
    const singular = name.replace(/ies$/, 'y').replace(/s$/, '')
    return (contains(query, name) || contains(query, singular) || contains(query, singular + 's') || contains(query, singular.replace(/y$/, 'ies')))
  }
  const namedCategories = categoryFields.filter(({ column }) => mentions(normalized(column)))
  const identifierCategories = categoryFields.filter(({ column, role }) =>
    ['identifier', 'entity'].includes(role) && / (?:id|identifier)$/.test(normalized(column)) && mentions(normalized(column).replace(/ (?:id|identifier)$/, '')))
  const locationCategories = /\blocations?\b/.test(query) ? categoryFields.filter(({ column }) => /\b(?:warehouse|facility|site|branch|location)\b/.test(normalized(column))) : []
  const categories = namedCategories.length ? namedCategories : identifierCategories.length ? identifierCategories
    : locationCategories.length === 1 ? locationCategories : []
  const dimensions = [...new Set([...categories.map(({ column }) => column), ...(previous?.dimension ? [previous.dimension] : []), ...semanticDimensions(fields)])]
  return { measures, matches, concepts, clues, primary, categories, dimensions }
}

export function planQuestion(question, fields, previous, role) {
  const query = normalized(question)
  if (/\b(?:future performance)\b/.test(query)) return clarify('Historical records can describe observed performance. A forecast requires a validated model, adequate history and stated assumptions.')
  if (/\b(?:forecast|predict|weather|lifetime value|guarantee|stock price|exchange rate|next year|next quarter|tomorrow)\b/.test(query)) return null
  if (/\b(?:cause|caused|causal)\b/.test(query)) return null
  if (/\bwhere\b/.test(query)) return null
  const { measures, matches, clues, concepts, primary, categories, dimensions } = chooseFields(fields, query, previous)
  const businessConcept = resolveBusinessConcept(query, measures)
  const count = !businessConcept && countRequest(query, fields)
  if (count) return count.reason ? clarify(count.reason) : metricPlan(count)
  const revenue = measures.find((field) => field.role === 'revenue')
  const profit = measures.find((field) => field.role === 'profit')
  const date = fields.find((field) => field.role === 'date' && contains(query, field.column))
    ?? fields.filter((field) => field.role === 'date').find((field) => /order|event|transaction|period/.test(normalized(field.column)))
    ?? fields.find((field) => field.role === 'date')
  const improvement = /\b(?:improve|improved|increase|boost|lift|raise|reduce|cut|trim|lower|grow|growth|reduction|optimize|improving|improvement|opportunities|recommend|recommendations|actionable|what should|what can we do|next steps)\b/.test(query)
  const followUp = ( /^(?:and|now|what about)\b/.test(query) || /\b(?:that|this group|there|weakest|strongest|underperforming|performing better|performing worse|why)\b/.test(query)) && Boolean(previous)
  const relationship = /\b(?:association|associated|correlation|correlate|relationship)\b/.test(query)
  const quality = /\b(?:data quality|duplicates?|completeness|missing values|blank values)\b/.test(query)
  const trend = /\b(?:trend|trends|over time|time series|month over month|month to month)\b/.test(query)
  const anomaly = /\b(?:anomal(?:y|ies)|outliers?|unusual|spikes?)\b/.test(query)
  const summary = /\b(?:analy[sz]e|assessment|assess|summari[sz]e|summary|findings|risks?|opportunities|stands out|business performance|need attention|understand|overview)\b/.test(query)
  const tradeoff = Boolean(revenue && profit && /\b(?:high|strong|highest)\b/.test(query) && /\b(?:low|weak|negative|lowest)\b/.test(query)
    && (concepts.includes('revenue') || matches.includes(revenue)) && (concepts.includes('profit') || matches.includes(profit)))
  const comparison = tradeoff || (categories.length > 0 && /\b(?:compare|by|which|top|bottom|highest|lowest|best|worst|perform|performing|strongest|contribut\w*|share)\b/.test(query))
  const direct = /^(?:(?:and|now)\s+)?(?:what (?:is|are|was|were|does|do)|how much|define|show me|what about)\b/.test(query)
    && (matches.length > 0 || concepts.length > 0 || businessConcept)
  const scalar = (direct || followUp && /^\s*(?:and|now|what about)\b/.test(query) || /\b(?:total|sum|average|mean|minimum|maximum|max|min|highest|lowest)\b/.test(query))
    && !comparison && !trend && !summary && !improvement && !relationship
  const targeted = improvement || comparison || scalar || trend || anomaly || relationship || businessConcept
  if (!targeted && !summary && !quality && !followUp) return null
  if (/\b(?:in|for)\s+\d{4}\b/.test(query) || /\b(?:ignoring|except|excluding|last \d+|previous quarter)\b/.test(query)) {
    return { intent: 'clarify', reason: 'Use workspace filters for that restriction, then ask against the current filtered view.', operations: [] }
  }
  let measure = primary
  if (businessConcept?.fields.length > 1 && !matches.some((field) => businessConcept.fields.includes(field)))
    return clarify('Specify which measure to use for ' + businessConcept.label + ': ' + businessConcept.fields.map(({ column }) => column).join(', ') + '.')
  if (businessConcept?.fields.length) measure = matches.find((field) => businessConcept.fields.includes(field)) ?? businessConcept.fields[0]
  if (followUp && !matches.length && previous?.measure) measure = measures.find((field) => field.column === previous.measure) ?? primary
  if (improvement && !matches.length && !businessConcept) {
    const role = /\b(?:cut|reduce|lower|save)\b.*\b(?:cost|costs|spend|spending|expenses)\b/.test(query) ? 'cost'
      : concepts.includes('profit') ? 'profit' : concepts.includes('revenue') ? 'revenue' : null
    if (role) measure = measures.find((field) => field.role === role)
  }
  if (comparison && !matches.length && !clues.length && /\bcampaigns?\b/.test(query)) {
    measure = measures.find((field) => field.weighting && /\bctr\b/.test(normalized(field.column))) ?? measure
  }
  if (businessConcept && !businessConcept.fields.length) {
    const pair = businessConcept.rate && rateComponents({ column: businessConcept.rate }, fields)
    if (pair) return metricPlan({ kind: 'weighted-rate', measure: pair.numerator, secondary: pair.numerator, denominator: pair.denominator, label: businessConcept.label })
    if (businessConcept.label === 'average order value' && revenue) {
      const order = countRequest('how many orders', fields)
      if (order?.measure) return metricPlan({ kind: 'order-value', measure: revenue.column, secondary: order.measure })
    }
    if (businessConcept.label === 'customer acquisition cost') {
      const spend = measures.filter(({ column }) => /^(?:customer )?acquisition (?:spend|cost|costs)$/.test(normalized(column)))
      const acquisitions = measures.filter(({ column }) => /^(?:new customers|customers acquired|(?:customer )?acquisitions)$/.test(normalized(column)))
      if (spend.length === 1 && acquisitions.length === 1) return metricPlan({ kind: 'weighted-rate', measure: spend[0].column,
        secondary: spend[0].column, denominator: acquisitions[0].column, label: 'Customer acquisition cost', unit: 'number', allowZero: true })
    }
    return clarify('This dataset cannot directly measure ' + businessConcept.label + '. To evaluate it, add ' + businessConcept.required + '.')
  }
  const exploratory = /\b(?:operational performance|business performance|dataset|operations|results|what should|what can we do|next steps|underperforming)\b/.test(query)
  if (improvement && !businessConcept && !matches.length && !clues.length && !concepts.length && !exploratory && !followUp && !summary)
    return clarify('I could not identify a measure for the requested improvement. Name a KPI or field to evaluate, or ask for a dataset overview.')
  const margin = /\b(?:profit margin|profitability)\b/.test(query) && revenue && profit
  if ((scalar || improvement) && /\bprofit margin\b/.test(query) && !margin && !matches.some((field) => field.role === 'margin'))
    return clarify('Profit margin requires recorded profit and revenue on the same rows or an explicit profit margin field.')
  if (improvement && margin && /\bprofit margin\b/.test(query)) {
    const discount = measures.find((field) => field.role === 'rate' && /\bdiscount\b/.test(normalized(field.column)))
    return { intent: 'improvement', measure: profit.column, operations: [
      { kind: 'margin', measure: profit.column, secondary: revenue.column },
      ...(discount ? [{ kind: 'relationship', measure: discount.column, secondary: profit.column, denominator: revenue.column }] : []),
    ], limitation: 'Use the observed margin as a baseline. Verify prices, discounts and direct costs before changing them.' }
  }
  if (scalar && margin && !/\b(?:arithmetic|minimum|maximum|max|min|total|sum)\b/.test(query)) {
    return { intent: 'metric', measure: profit.column, operations: [{ kind: 'margin', measure: profit.column, secondary: revenue.column }] }
  }
  if (scalar && margin && /\b(?:arithmetic|minimum|maximum|max|min)\b/.test(query) && !matches.some((field) => field.role === 'margin'))
    return clarify('This dataset has no recorded row-level profit margin field. Ask for the overall profit margin to use paired profit and revenue.')
  if (scalar && /\b(?:in|within) (?!this dataset|the dataset|the current view|usd\b)[\p{L}\d][\p{L}\d ]*$/u.test(query)) {
    return { intent: 'clarify', reason: 'Apply that group or date restriction in Explore Data, then use Current filtered view to calculate the result.', operations: [] }
  }
  if (scalar && (!measure || (!matches.length && !clues.length && !followUp))) {
    return { intent: 'clarify', reason: 'Which measure should I calculate? Available measures include ' + take(measures, 5).map(({ column }) => column).join(', ') + '.', operations: [] }
  }
  if (targeted && !relationship && !tradeoff && !improvement && matches.length > 1 && !(summary || quality)) {
    return { intent: 'clarify', reason: 'Choose one measure for this comparison: ' + matches.map(({ column }) => column).join(', ') + '.', operations: [] }
  }
  if (scalar && !matches.length && clues.length > 1 && !businessConcept)
    return clarify('Multiple measures match this request. Specify ' + clues.map(({ column }) => column).join(', ') + '.')
  const explicitUnknown = concepts.length > 0 && clues.length === 0 && !matches.length
  if ((!measure || explicitUnknown) && targeted && !quality && !summary && !followUp) {
    return { intent: 'clarify', reason: 'The requested measure is unavailable. I can use ' + (take(measures, 5).map(({ column }) => column).join(', ') || 'record counts and data-quality checks') + '. Which should I investigate?', operations: [{ kind: 'quality' }] }
  }
  if (relationship) {
    const pair = [...new Set([...matches, ...clues])]
    const rawRate = pair.find((field) => field.role === 'rate' || field.role === 'ratio')
    if (rawRate && margin) return { intent: 'relationship', measure: profit.column, operations: [{ kind: 'relationship', measure: rawRate.column, secondary: profit.column, denominator: revenue.column }] }
    if (pair.length !== 2) return { intent: 'clarify', reason: 'A relationship needs two numeric measures. Which two fields should I compare?', operations: [] }
    return { intent: 'relationship', measure: pair[0].column, operations: [{ kind: 'relationship', measure: pair[0].column, secondary: pair[1].column }] }
  }
  if (scalar) {
    if (/\b(?:share|contribution|percent(?:age)? of total)\b/.test(query))
      return clarify('Ask for contribution by a grouping field, such as “What is the percentage of total sales by Region?”')
    const requestedAverage = /\b(?:average|mean)\b/.test(query)
    const total = /\b(?:total|sum)\b/.test(query)
    if (total && (['rate', 'margin', 'ratio'].includes(measure.role) || margin)) {
      const money = measures.find((field) => field.role === 'amount' && /\bdiscount\b/.test(normalized(field.column)))
      return clarify('Adding ' + (margin ? 'profit margin' : measure.column) + ' rates or ratios does not produce a meaningful total. Ask for the overall rate or the arithmetic mean of the recorded values.'
        + (/\bdiscount\b/.test(query) ? money ? ' For a monetary total, ask for total ' + money.column + '.' : ' Summing monetary discounts requires a discount amount field.' : ''))
    }
    const explicitAggregation = /\b(?:minimum|min|lowest)\b/.test(query) ? 'minimum' : /\b(?:maximum|max|highest)\b/.test(query) ? 'maximum'
      : /\b(?:arithmetic|unweighted|per record|per row)\b/.test(query) ? 'arithmetic-average' : requestedAverage && !businessConcept?.label.startsWith('average ') ? 'average'
        : total ? 'sum' : null
    const aggregation = explicitAggregation ?? (followUp && !matches.length ? previous?.aggregation : null) ?? measure.aggregation
    const pair = aggregation === 'average' && measure.weighting
    return { intent: 'metric', measure: measure.column, operations: [pair
      ? { kind: 'weighted-rate', measure: measure.column, secondary: pair.numerator, denominator: pair.denominator }
      : { kind: 'metric', measure: measure.column, aggregation }] }
  }
  if (quality && !summary && !improvement) return { intent: 'quality', operations: [{ kind: 'quality' }] }
  if (anomaly && !summary && !improvement) return { intent: 'anomaly', measure: measure.column, operations: [{ kind: 'anomaly', measure: measure.column }] }

  const intent = tradeoff ? 'tradeoff' : comparison ? 'comparison' : followUp ? 'follow-up' : improvement ? 'improvement' : trend ? 'trend' : 'summary'
  const dimension = dimensions[0]
  const weak = /\b(?:weakest|underperforming|performing poorly|worst|lowest|bottom)\b/.test(query)
  const contribution = /\b(?:contribut\w*|share|percent(?:age)? of total)\b/.test(query)
  const arithmetic = /\b(?:arithmetic|unweighted|per record|per row)\b/.test(query)
  const groupAggregation = comparison && !tradeoff
    ? arithmetic ? 'arithmetic-average' : /\b(?:average|mean)\b/.test(query) ? 'average' : null
    : null
  if (comparison && !contribution && /\b(?:total|sum)\b/.test(query) && ['rate', 'margin', 'ratio'].includes(measure?.role))
    return clarify('Adding ' + measure.column + ' rates or ratios does not produce a meaningful total. Compare the rates by group or ask for the arithmetic average.')
  const focus = previous?.dimension && previous?.top && /\b(?:why|that|there)\b/.test(query) && !weak ? { column: previous.dimension, label: previous.top } : null
  const operations = []
  if (focus && measure) operations.push({ kind: 'focus', measure: measure.column, dimension: focus.column, label: focus.label, aggregation: previous?.aggregation })
  if (trend) {
    if (date && measure) operations.push({ kind: 'trend', measure: measure.column, dimension: date.column })
  } else if (measure) {
    if (intent !== 'comparison' && intent !== 'tradeoff') operations.push({ kind: 'metric', measure: measure.column, aggregation: measure.aggregation })
    if (tradeoff && dimension) operations.push({ kind: 'segments', dimension, measure: revenue.column, secondary: profit.column, tradeoff: true })
    else {
      const inherited = previous?.dimension && weak ? [previous.dimension, ...dimensions] : dimensions
      for (const group of take([...new Set(inherited)], comparison || role === 'Employee' ? 1 : role === 'Executive' ? 2 : 3)) {
        if (focus?.column === group) continue
        operations.push({ kind: 'segments', measure: measure.column, dimension: group, secondary: measure.role === 'revenue' ? profit?.column : undefined, explicit: categories.some((field) => field.column === group), contribution, aggregation: groupAggregation })
      }
    }
    if (!comparison && date) operations.push({ kind: 'trend', dimension: date.column, measure: measure.column })
    if (!comparison && revenue && profit && (summary || ['revenue', 'profit', 'margin'].includes(measure.role))) operations.push({ kind: 'margin', measure: profit.column, secondary: revenue.column })
  }
  if (summary || (improvement && !comparison) || !operations.length) operations.push({ kind: 'quality' })
  if (improvement && profit && revenue && ['revenue', 'profit', 'margin'].includes(measure?.role)) {
    const discount = measures.find((field) => field.role === 'rate' && /\bdiscount\b/.test(normalized(field.column)))
    if (discount) operations.push({ kind: 'relationship', measure: discount.column, secondary: profit.column, denominator: revenue.column })
  }
  return { intent, measure: measure?.column, dimension, weak, focus, operations: take(operations, 9),
    limitation: trend && !date ? 'There is no recognized date field, so a time trend is unavailable.' : comparison && !dimension ? 'There is no suitable grouping field in this dataset.' : null }
}

const groupRows = (rows, key, label) => rows.filter((row) => bounded(String(row[key] ?? '').trim() || '(Missing)') === label)
const baseFact = (operation, columns, calculation, detail, values, extra = {}) => ({ operation, columns, calculation, detail, values, ...extra })

const operations = {
  records({ rows }) {
    return baseFact('records', [], 'Count the rows in the applied scope', 'There are **' + format(rows.length) + '** records in this scope.', { count: rows.length })
  },
  'order-value'({ rows, op }) {
    const valid = rows.filter((row) => String(row[op.secondary] ?? '').trim() && toFiniteNumber(row[op.measure]) !== null)
    const orders = new Set(valid.map((row) => String(row[op.secondary]))).size
    if (!orders) return null
    const total = valid.reduce((sum, row) => sum + toFiniteNumber(row[op.measure]), 0)
    return baseFact('order-value', [op.measure, op.secondary], 'Sum recorded sales divided by distinct orders with numeric sales',
      'Average order value is **' + format(total / orders) + '** across ' + format(orders) + ' distinct orders with valid sales.', { ratio: total / orders, orders, total })
  },
  metric({ rows, field, op }) {
    if (op.aggregation === 'average' && field.weighting) return operations['weighted-rate']({ rows, field,
      op: { secondary: field.weighting.numerator, denominator: field.weighting.denominator } })
    const metric = calculateMetric(rows, field, op.aggregation)
    if (metric.value === null) return null
    if (op.aggregation === 'distinct') return baseFact('metric', [field.column], 'Count distinct nonblank identifiers in the selected records',
      'There are **' + format(metric.value) + '** distinct values of **' + bounded(field.column) + '** across ' + format(metric.count) + ' selected records.',
      { distinct: metric.value, count: metric.count })
    const label = { sum: 'total', average: field.role === 'rate' || field.role === 'ratio' ? 'arithmetic average of recorded values for' : 'average',
      'arithmetic-average': 'arithmetic average of recorded values for', maximum: 'maximum', minimum: 'minimum' }[op.aggregation]
    return baseFact('metric', [field.column], label + ' across valid numeric values', 'The ' + label + ' **' + bounded(field.column) + '** is **' + format(metric.value, metric.unit) + '** across ' + metric.count + ' valid rows.',
      { [op.aggregation]: metric.value, count: metric.count })
  },
  'weighted-rate'({ rows, field, op }) {
    const result = pairedMargin(rows, op.denominator, op.secondary, { positive: !op.allowZero, nonnegative: op.allowZero })
    if (result.value === null) return null
    const method = 'Sum of ' + bounded(op.secondary) + ' divided by sum of ' + bounded(op.denominator) + ' on paired rows'
    return baseFact('weighted-rate', [...new Set([field.column, op.secondary, op.denominator])], method,
      '**' + bounded(op.label ?? field.column) + '** is **' + format(result.value, op.unit ?? 'fraction') + '** (' + format(result.profit) + ' / ' + format(result.sales) + ', ' + result.count + ' paired rows). ' + method + '.',
      { ratio: result.value, numerator: result.profit, denominator: result.sales, count: result.count })
  },
  margin({ rows, op }) {
    const result = pairedMargin(rows, op.secondary, op.measure)
    return result.value === null ? null : baseFact('margin', [op.measure, op.secondary], 'Sum of profit divided by sum of revenue on the same valid rows',
      'Aggregate profit margin is **' + format(result.value, 'fraction') + '** across ' + result.count + ' paired rows.',
      { ratio: result.value, profit: result.profit, revenue: result.sales, count: result.count })
  },
  segments({ rows, field, op }) {
    const aggregation = op.aggregation ?? field.aggregation
    const average = aggregation === 'average' || aggregation === 'arithmetic-average'
    const weighting = aggregation === 'average' ? field.weighting : null
    const minCount = op.explicit ? 1 : enough(rows)
    const groupResult = analyzeSegments(rows, op.dimension, field.column, { limit: 100, sortBy: average ? 'average' : 'total', minCount, weighting, unit: field.unit })
    const all = groupResult.groups.filter((row) => row.count >= minCount)
    if (all.length < 2) return null
    const top = all[0]
    const low = groupResult.lowest
    const balanced = op.secondary && field.role === 'revenue'
    const candidates = op.tradeoff ? all : [...new Set([...all.slice(0, 6), low])]
    const buckets = balanced ? new Map(candidates.map(({ label }) => [label, []])) : null
    if (buckets) for (const row of rows) {
      const label = String(row[op.dimension] ?? '').trim() || '(Missing)'
      buckets.get(label)?.push(row)
    }
    const table = candidates.map((row) => {
      const margin = balanced ? pairedMargin(buckets.get(row.label), field.column, op.secondary) : null
      return { label: bounded(row.label), value: average ? row.average : row.total, count: row.count,
        average: row.average, share: average ? null : row.share, profit: margin?.count ? margin.profit : null, margin: margin?.value ?? null }
    })
    const key = average ? 'average' : 'total'
    const rankingLabel = weighting ? 'weighted rate' : aggregation === 'arithmetic-average' ? 'arithmetic average' : key
    const units = weighting ? 'fraction' : field.unit
    const eligibleProfit = table.filter((row) => Number.isFinite(row.profit)).map((row) => row.profit).sort((a, b) => a - b)
    const profitMedian = eligibleProfit[Math.floor(eligibleProfit.length / 2)]
    const medianSales = table[Math.floor(table.length / 2)].value
    const flagged = op.tradeoff ? table.filter((item) => item.value >= medianSales && item.profit !== null && item.profit < profitMedian) : []
    const text = op.tradeoff
      ? (flagged.length ? flagged.slice(0, 4).map((item) => item.label + ' (' + format(item.value) + ' sales, ' + format(item.profit) + ' profit)').join('; ') + ' meet the peer comparison for higher sales and lower profit.'
        : 'No ' + bounded(op.dimension) + ' group met the higher-sales and lower-profit peer thresholds.')
        + (low.rank > all.length ? ' The peer comparison covers the top ' + all.length + ' groups by sales.' : '')
      : '**' + bounded(top.label) + '** leads ' + bounded(op.dimension) + ' by ' + rankingLabel + ' ' + bounded(field.column) + ' at **' + format(top[key], units) + '** (' + top.count + ' valid rows). **' + bounded(low.label) + '** is lowest at **' + format(low[key], units) + '** (' + low.count + ' rows).'
        + (op.contribution ? !average && top.share !== null ? ' The leading group accounts for **' + format(top.share, 'percent') + '** of the scoped total.' : ' Contribution percentages require a positive, additive total and nonnegative group totals.' : '')
    return baseFact('segments', [op.dimension, field.column, ...(balanced ? [op.secondary] : []), ...(weighting ? [weighting.numerator, weighting.denominator] : [])],
      'Group ' + rankingLabel + ' ranking. Minimum ' + minCount + ' observations. Profit and margin use paired rows where available.',
      text + (Math.min(top.count, low.count) < 5 ? ' These groups have small samples.' : ''),
      { highest: top[key], lowest: low[key], highestCount: top.count, lowestCount: low.count },
      { title: rankingLabel[0].toUpperCase() + rankingLabel.slice(1) + ' ' + bounded(field.column) + ' by ' + bounded(op.dimension), unit: units, weighted: Boolean(weighting), table: take(table, 8), top: bounded(top.label), low: bounded(low.label), weak: flagged.slice(0, 4).map((row) => row.label) })
  },
  trend({ rows, op, field }) {
    const months = new Map()
    for (const row of rows) {
      const date = parseDate(row[op.dimension])
      const weight = field.weighting ? toFiniteNumber(row[field.weighting.denominator]) : 1
      const value = toFiniteNumber(row[field.weighting?.numerator ?? field.column])
      if (!date || value === null || weight === null || weight <= 0) continue
      const month = date.toISOString().slice(0, 7)
      const point = months.get(month) ?? { value: 0, count: 0, weight: 0 }
      point.value += value
      point.count += 1
      point.weight += weight
      months.set(month, point)
    }
    const average = field.aggregation === 'average'
    const series = [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-12)
      .map(([label, entry]) => ({ label, value: average ? entry.value / entry.weight : entry.value, count: entry.count }))
      .filter(({ value }) => Number.isFinite(value))
    if (series.length < 2) return null
    const unit = field.weighting ? 'fraction' : field.unit
    const first = series[0]
    const last = series.at(-1)
    return baseFact('trend', [op.dimension, field.column, ...(field.weighting ? [field.weighting.numerator, field.weighting.denominator] : [])], (field.weighting ? 'Ratio of sums' : average ? 'Average' : 'Sum') + ' by UTC calendar month using observed records',
      '**' + bounded(field.column) + '** moved from **' + format(first.value, unit) + '** in ' + first.label + ' (' + first.count + ' rows) to **' + format(last.value, unit) + '** in ' + last.label + ' (' + last.count + ' rows). Coverage or volume can differ by month.',
      { first: first.value, last: last.value, firstCount: first.count, lastCount: last.count }, { title: 'Monthly ' + bounded(field.column), unit, table: series })
  },
  relationship({ rows, op }) {
    const values = rows.map((row) => {
      const x = toFiniteNumber(row[op.measure])
      const y = toFiniteNumber(row[op.secondary])
      const denominator = op.denominator ? toFiniteNumber(row[op.denominator]) : 1
      return { x, y: denominator > 0 && y !== null ? y / denominator : null }
    })
    const result = calculateCorrelations(values, ['x', 'y'])[0]
    if (!result) return null
    const comparison = op.denominator ? 'row-level profit margin on positive revenue' : bounded(op.secondary)
    return baseFact('relationship', [op.measure, op.secondary, ...(op.denominator ? [op.denominator] : [])],
      'Pearson correlation across valid pairs. For margins, exclude rows with non-positive revenue.',
      '**' + bounded(op.measure) + '** and **' + comparison + '** have Pearson r = **' + result.correlation.toFixed(2) + '** across ' + result.pairedRows + ' paired rows. This is an association. Product mix, prices and costs may confound it.',
      { correlation: result.correlation, pairedRows: result.pairedRows })
  },
  quality({ context }) {
    const missing = context.fieldProfiles.filter((field) => field.missing).sort((a, b) => b.missing - a.missing).slice(0, 4)
    return baseFact('quality', missing.map(({ column }) => column), 'Count blank cells and exact repeated rows across the active scope',
      format(context.missingCells) + ' blank cells and ' + format(context.duplicateRows) + ' exact duplicate rows across ' + format(context.rows) + ' records.'
      + (missing.length ? ' Most affected: ' + missing.map((field) => bounded(field.column) + ' (' + field.missing + ' blank)').join(', ') + '.' : ''),
      { blankCells: context.missingCells, exactDuplicateRows: context.duplicateRows, rows: context.rows })
  },
  anomaly({ rows, field }) {
    const result = detectOutliers(rows, field.column)
    if (result.lowerFence === null) return null
    return baseFact('anomaly', [field.column], '1.5 × IQR fences on valid numerical observations',
      format(result.count) + ' values in **' + bounded(field.column) + '** fall outside the screening fences of ' + format(result.lowerFence, field.unit) + ' and ' + format(result.upperFence, field.unit) + '. An unusual value can be a legitimate event.',
      { count: result.count, lowerFence: result.lowerFence, upperFence: result.upperFence })
  },
  focus({ rows, field, op }) {
    const group = groupRows(rows, op.dimension, op.label)
    const aggregation = op.aggregation ?? field.aggregation
    const result = calculateMetric(group, field, aggregation)
    const full = calculateMetric(rows, field, aggregation)
    if (result.value === null) return null
    if (field.weighting && aggregation === 'average') return baseFact('focus', [op.dimension, field.column, field.weighting.numerator, field.weighting.denominator],
      'Ratio of sums on paired observations with positive denominators',
      '**' + op.label + '** recorded **' + format(result.value, 'fraction') + '** versus **' + format(full.value, 'fraction') + '** across the active scope (' + result.count + ' vs. ' + full.count + ' valid pairs).',
      { group: result.value, count: result.count, overallCount: full.count, overall: full.value })
    const average = calculateMetric(group, field, 'arithmetic-average')
    const overall = calculateMetric(rows, field, 'arithmetic-average')
    return baseFact('focus', [op.dimension, field.column], 'Group contribution, record count and per-record average compared with the full selected scope',
      '**' + op.label + '** has ' + result.count + ' valid ' + bounded(field.column) + ' rows out of ' + full.count + '. Its per-record average is **' + format(average.value, field.unit) + '** versus **' + format(overall.value, field.unit) + '** overall. Volume and value per record are observable contributors.',
      { group: result.value, count: result.count, overallCount: full.count, groupAverage: average.value, overallAverage: overall.value })
  },
}

function recommendation(fact, plan) {
  const dimension = fact.columns[0]
  const metric = fact.columns[1]
  switch (fact.operation) {
    case 'segments': {
      if (plan.intent === 'tradeoff' && fact.weak?.length) return 'Audit price, discounts and direct costs for ' + fact.weak.join(', ') + ' before trying to grow volume. Their peer ranking suggests revenue and profit are diverging.'
      if (plan.intent === 'tradeoff') return null
      if (!fact.low) return 'Narrow this high-cardinality grouping before choosing an underperforming group.'
      if (fact.weighted && /\b(?:ctr|click.through)\b/i.test(metric)) {
        const gap = (fact.values.highest - fact.values.lowest) * 100
        return gap > 0 ? 'Review ad creative and audience targeting for ' + fact.low + '. Its weighted CTR trails ' + fact.top + ' by ' + format(gap) + ' percentage points. Compare placements with similar impression volumes before testing a change.' : null
      }
      if (fact.weighted) return 'Compare ' + fact.low + ' and ' + fact.top + ' using the observed numerator and exposure volumes. Check whether their mix differs before testing a change.'
      if (plan.weak) return 'Review ' + fact.low + ' by product or channel. Its ' + metric + ' is ' + format(fact.values.lowest, fact.unit) + ' versus ' + format(fact.values.highest, fact.unit) + ' in ' + fact.top + '. Compare volume and per-record values before testing an intervention.'
      if (fact.table[0]?.share >= 25 && /\b(?:sales|revenue)\b/i.test(metric)) return 'Start with ' + fact.top + ', which accounts for ' + format(fact.table[0].share, 'percent') + ' of ' + metric + '. Compare margin, product mix and record count with ' + fact.low + ' before choosing where to run a small pilot.'
      return 'Compare ' + fact.low + ' with ' + fact.top + ' on record count and average ' + metric + '. Use that comparison to choose one ' + dimension + ' for a small pilot.'
    }
    case 'trend': return fact.values.last < fact.values.first
      ? 'Investigate the decline from ' + format(fact.values.first, fact.unit) + ' to ' + format(fact.values.last, fact.unit) + ' in ' + fact.title.replace(/^Monthly /, '') + '. Compare the same segments across both periods and verify coverage.'
      : 'Compare reporting coverage and segment mix in the two months before attributing the movement to performance.'
    case 'relationship': return 'Compare the relationship within comparable categories and periods. If budgeting a change, run a controlled pilot before attributing an effect.'
    case 'anomaly': return fact.values.count ? 'Inspect the flagged records against the original system and annotate any confirmed unusual events.' : null
    case 'quality': return fact.values.blankCells || fact.values.exactDuplicateRows ? 'Check ' + (fact.columns.length ? bounded(fact.columns[0]) + ' and repeated records' : 'repeated records') + ' against the source before using the resulting aggregates to make decisions.' : null
    case 'focus': return 'Compare the observed volume and average with comparable groups. Review group mix before trying to reproduce the result.'
    default: return null
  }
}

export function supplementalOperations(plan, profile) {
  if (!['improvement', 'summary', 'follow-up'].includes(plan.intent) || !plan.measure) return []
  const candidates = [{ kind: 'anomaly', measure: plan.measure, category: 'screen-for-outliers' }]
  const trend = plan.operations.find((operation) => operation.kind === 'trend')
  const related = semanticMeasures(profile).find((field) => field.column !== plan.measure && ['profit', 'cost', 'revenue'].includes(field.role))
  if (trend && related) candidates.push({ kind: 'trend', measure: related.column, dimension: trend.dimension, category: 'compare-related-monthly-trend' })
  return candidates
}

export function executePlan(plan, { rows, context, profile }) {
  const fields = new Map(profile.map((field) => [field.column, field]))
  const selectedRows = plan.focus ? groupRows(rows, plan.focus.column, plan.focus.label) : rows
  const facts = []
  for (const op of plan.operations ?? []) {
    if (!Object.hasOwn(operations, op.kind) || [op.measure, op.secondary, op.dimension, op.denominator].some((key) => key != null && !fields.has(key))) continue
    const scopeRows = plan.focus && ['segments', 'trend'].includes(op.kind) ? selectedRows : rows
    const computed = operations[op.kind]({ rows: scopeRows, context, field: fields.get(op.measure), op })
    if (!computed || Object.values(computed.values).some((value) => !Number.isFinite(value))) continue
    const id = 'f' + (facts.length + 1)
    const action = recommendation(computed, plan)
    facts.push({ ...computed, id, action })
  }
  return facts
}

export function analyticalAnswer(plan, facts, { role, fileName, rows }) {
  const segment = facts.find((fact) => fact.operation === 'segments' && (!plan.dimension || fact.columns[0] === plan.dimension))
  const anchor = segment ? { measure: segment.columns[1], dimension: segment.columns[0], top: segment.top, low: segment.low }
    : plan.measure ? { measure: plan.measure, ...(plan.focus && { dimension: plan.focus.column, top: plan.focus.label }) } : null
  const main = facts.find((fact) => plan.weak && fact.operation === 'segments') ?? facts[0]
  const title = plan.intent === 'summary' ? role + ' analysis' : plan.intent === 'metric' ? 'Calculated facts' : 'Analysis and next steps'
  const ordered = main ? [main, ...facts.filter((fact) => fact !== main)] : []
  const supporting = plan.reason ? ordered : ordered.slice(1)
  const actions = ordered.filter((fact) => fact.action).slice(0, role === 'Employee' ? 2 : 4)
  const answer = [
    '### ' + title,
    plan.reason ?? main?.detail ?? plan.limitation ?? 'This scope has insufficient comparable observations for the requested analysis. Try the complete dataset or choose another field.',
    supporting.length ? '### Verified findings' : '',
    supporting.length ? supporting.map((fact) => '- [' + fact.id + '] ' + fact.detail).join('\n') : '',
    actions.length ? '### Recommended checks and actions' : '',
    actions.map((fact) => '- [' + fact.id + '] ' + fact.action).join('\n'),
    plan.limitation,
    actions.length ? 'Treat the next steps as hypotheses. Observed differences and associations cannot establish their causes or guarantee an outcome.' : '',
    'Source: ' + bounded(fileName) + '; ' + format(rows) + ' rows in the chosen scope.',
  ].filter(Boolean).join('\n\n')
  return { kind: !facts.length || plan.intent === 'clarify' ? 'abstain' : plan.intent === 'metric' ? 'answer' : 'analysis', intent: plan.intent, answer, findings: facts, anchor,
    operations: plan.operations.map((op) => op.kind), evidence: { columns: [...new Set(facts.flatMap((fact) => fact.columns))],
      calculation: facts.length === 1 ? facts[0].calculation : 'Verified analytical operations are listed with each finding.', values: facts.length === 1 ? facts[0].values : undefined } }
}
