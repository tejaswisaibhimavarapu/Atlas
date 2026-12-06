import { isLikelyIdentifier, toFiniteNumber } from './analysis-core.mjs'

export const semanticRoles = ['revenue', 'profit', 'cost', 'quantity', 'amount', 'rate', 'margin', 'ratio', 'number', 'date', 'dimension', 'identifier', 'entity', 'high-cardinality', 'text', 'boolean', 'sensitive', 'unknown']
const sensitiveName = /\b(?:ssn|social security|password|passcode|secret|api key|token|card number|iban|bank account|birth date|diagnosis|medical|email|phone|address)\b/
const additive = new Set(['revenue', 'profit', 'cost', 'quantity', 'amount'])
const rates = new Set(['rate', 'margin', 'ratio'])
const priority = ['revenue', 'profit', 'margin', 'cost', 'quantity', 'amount', 'rate', 'ratio', 'entity', 'number']
const dimensionNames = /\b(?:region|territory|division|category|segment|channel|market|department|team|mode|product type|status|supplier|platform|stage|priority|warehouse|facility)\b/
const labels = (column) => column.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_/-]+/g, ' ').toLowerCase()
export const isSensitiveFieldName = (column) => sensitiveName.test(labels(column))
const percentFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const amountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

export function formatSemanticValue(value, unit = 'number') {
  if (!Number.isFinite(value)) return 'Unavailable'
  if (unit === 'fraction') return percentFormat.format(value * 100) + '%'
  if (unit === 'percent') return percentFormat.format(value) + '%'
  return amountFormat.format(value)
}

export function profileSemantics(context, rows, overrides = {}) {
  const numeric = new Set(context.numericStats.map(({ column }) => column))
  const step = Math.max(1, Math.ceil(rows.length / 128))
  const sample = rows.filter((_, index) => index % step === 0)
  const profile = context.fieldProfiles.map((field) => {
    const name = labels(field.column)
    const values = sample.map((row) => row[field.column]).filter((value) => value != null && String(value).trim())
    const normalized = values.map((value) => String(value).trim().toLowerCase())
    const nums = values.map(toFiniteNumber).filter((value) => value !== null)
    const uniqueRatio = field.uniqueValues / Math.max(1, field.nonEmpty)
    const hasPercent = normalized.some((value) => value.endsWith('%'))
    let role = 'unknown'
    let confidence = 'high'
    const looksLikeId = isLikelyIdentifier(name) || /\b(?:identifier|uuid|guid|tracking number|serial number|record key|record number)\b/.test(name)
      || (uniqueRatio >= .9 && /\b(?:ref|reference|key|number)$/.test(name))
    if (isSensitiveFieldName(field.column)) role = 'sensitive'
    else if (looksLikeId || /\b(?:customer|client|account|member|patient|visitor) name\b/.test(name)) {
      role = /\b(?:customer|client|account|member|visitor|subscriber)\b/.test(name) ? 'entity' : 'identifier'
    } else if (field.type === 'date') role = 'date'
    else if (normalized.length && normalized.every((value) => /^(true|false|yes|no)$/.test(value))) role = 'boolean'
    else if (numeric.has(field.column)) {
      if (/\b(?:profit|operating|gross|net) margin\b/.test(name)) role = 'margin'
      else if (/\b(?:ratio|roas|roi|per click|per acquisition|per order|per unit|unit price|cac|aov|customer acquisition cost|average order value|inventory turnover|stock turnover|productivity|output per hour|csat|nps|satisfaction score)\b/.test(name)) role = 'ratio'
      else if (!hasPercent && /\b(?:discount (?:amount|value|dollars|cost)|(?:amount|value) of discount)\b/.test(name)) role = 'amount'
      else if (hasPercent || /%|\b(?:rate|percent|percentage|pct|ctr|cvr|utilization|retention|discount)\b/.test(name)) role = 'rate'
      else if (/\b(?:profit|earnings|net income|contribution)\b/.test(name)) role = 'profit'
      else if (/\b(?:sales|revenue|turnover|gmv|sales proceeds|billings)\b/.test(name)) role = 'revenue'
      else if (/\b(?:cost|spend|expense|outlay|budget|cogs)\b/.test(name)) role = 'cost'
      else if (/\b(?:quantity|units|count|volume|impressions|clicks|conversions|sessions|orders|shipments|tickets|defects|incidents|visits)\b/.test(name)) role = 'quantity'
      else if (/\b(?:amount|payout|payment|value in|balance)\b/.test(name) || normalized.some((value) => /^[$€£₹]/u.test(value))) role = 'amount'
      else { role = 'number'; confidence = 'low' }
    } else if (/\b(?:comments?|notes?|description|message|review|remarks)\b/.test(name) || normalized.some((value) => value.length > 100)) role = 'text'
    else if (field.uniqueValues >= 20 && (uniqueRatio >= 0.5 || field.uniqueValues > 100)) role = 'high-cardinality'
    else if (field.uniqueValues > 1) { role = 'dimension'; confidence = dimensionNames.test(name) ? 'high' : 'medium' }
    else confidence = 'low'

    if (role !== 'sensitive' && Object.hasOwn(overrides, field.column) && semanticRoles.includes(overrides[field.column])) {
      const chosen = overrides[field.column]
      if ((!additive.has(chosen) && !rates.has(chosen) && chosen !== 'number') || numeric.has(field.column)) {
        role = chosen
        confidence = 'user-set'
      }
    }
    const percent = role === 'rate' || role === 'margin' || (role === 'ratio' && hasPercent)
    const unit = percent ? (!hasPercent && nums.length && nums.every((value) => Math.abs(value) <= 1) ? 'fraction' : 'percent') : 'number'
    return {
      column: field.column, role, confidence, unique: field.uniqueValues, numeric: numeric.has(field.column), unit,
      aggregation: additive.has(role) ? 'sum' : role === 'entity' ? 'distinct' : rates.has(role) || role === 'number' ? 'average' : null,
      preferredDimension: (role === 'dimension' || role === 'boolean') && field.uniqueValues >= 2 && field.uniqueValues <= 50
        && (uniqueRatio <= 0.66 || (field.nonEmpty <= 4 && field.uniqueValues === 2)),
      roleLabel: role,
    }
  })
  return profile.map((field) => ({ ...field, weighting: rateComponents(field, profile) || null }))
}

export function semanticMeasures(profile) {
  return profile.filter((field) => field.numeric && field.aggregation && field.role !== 'entity')
    .sort((left, right) => priority.indexOf(left.role) - priority.indexOf(right.role))
}

export function semanticDimensions(profile) {
  const score = (field) => {
    const name = labels(field.column)
    if (/\b(?:region|territory|warehouse|department|channel|market)\b/.test(name)) return 0
    if (/\b(?:category|segment|status|mode)\b/.test(name)) return 1
    return 2
  }
  return profile.filter((field) => field.preferredDimension).sort((a, b) => score(a) - score(b) || a.unique - b.unique).map((field) => field.column)
}

export function rateComponents(field, profile) {
  if (field.role && !rates.has(field.role)) return null
  const name = labels(field.column)
  const find = (pattern) => {
    const candidates = profile.filter((entry) => entry.numeric && entry.role === 'quantity' && pattern.test(labels(entry.column)))
    return candidates.length === 1 ? candidates[0] : null
  }
  let numerator
  let denominator
  if (/\b(?:ctr|click through rate|clickthrough rate)\b/.test(name)) {
    numerator = find(/\bclicks\b/)
    denominator = find(/\bimpressions\b/)
  } else if (/\b(?:cvr|conversion rate)\b/.test(name)) {
    numerator = find(/\bconversions\b/)
    denominator = find(/\b(?:clicks|sessions|visits)\b/)
  } else if (/\b(?:defect rate|rejection rate)\b/.test(name)) {
    numerator = find(/\b(?:defects|rejections)\b/)
    denominator = find(/\b(?:quantity|units|inspections)\b/)
  }
  return numerator && denominator && { numerator: numerator.column, denominator: denominator.column }
}

export function calculateMetric(rows, field, aggregation = field.aggregation) {
  if (aggregation === 'distinct') {
    const distinct = new Set(rows.map((row) => row[field.column]).filter((value) => value != null && String(value).trim()).map(String))
    return { value: distinct.size, count: rows.length, unit: 'number' }
  }
  if (aggregation === 'average' && field.weighting) return pairedMargin(rows, field.weighting.denominator, field.weighting.numerator, { positive: true })
  let base = 0
  let n = 0
  let min = Infinity
  let max = -Infinity
  for (const row of rows) {
    const value = toFiniteNumber(row[field.column])
    if (value === null) continue
    n += 1
    base += value
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  const value = !n ? null : aggregation === 'minimum' ? min : aggregation === 'maximum' ? max
    : ['average', 'arithmetic-average'].includes(aggregation) ? base / n : base
  return { value: Number.isFinite(value) ? value : null, count: n, unit: field.unit }
}

export function pairedMargin(rows, revenue, profit, { positive = false, nonnegative = false } = {}) {
  let net = 0
  let sales = 0
  let count = 0
  for (const row of rows) {
    const amount = toFiniteNumber(row[revenue])
    const earnings = toFiniteNumber(row[profit])
    if (amount === null || earnings === null || (positive && amount <= 0) || (nonnegative && amount < 0)) continue
    sales += amount
    net += earnings
    count += 1
  }
  const value = sales > 0 ? net / sales : null
  return { value: Number.isFinite(value) ? value : null, count, unit: 'fraction', sales, profit: net }
}

export function buildKpis(rows, profile, role, choices = {}) {
  const measures = semanticMeasures(profile)
  const revenue = measures.find((field) => field.role === 'revenue')
  const profit = measures.find((field) => field.role === 'profit')
  const fields = [...measures.filter((field) => field.role !== 'margin'), ...profile.filter((field) => field.role === 'entity').slice(0, 1)]
  if (!revenue || !profit) fields.push(...measures.filter((field) => field.role === 'margin'))
  if (role === 'Employee') fields.sort((a, b) => Number(b.role === 'quantity') - Number(a.role === 'quantity'))
  if (role === 'Manager') fields.sort((a, b) => Number(['revenue', 'cost', 'quantity'].includes(b.role)) - Number(['revenue', 'cost', 'quantity'].includes(a.role)))
  const max = role === 'Executive' ? 4 : role === 'Manager' ? 5 : role === 'Employee' ? 3 : 10
  const cards = fields.slice(0, max).map((field) => {
    const requested = Object.hasOwn(choices, field.column) ? choices[field.column] : null
    const aggregation = field.numeric && ['sum', 'average'].includes(requested) && !(requested === 'sum' && rates.has(field.role)) ? requested : field.aggregation
    const pair = aggregation === 'average' && field.weighting
    const result = calculateMetric(rows, field, aggregation)
    if (pair) return { ...result, field: field.column, label: field.column, aggregation: 'ratio of sums', note: pair.numerator + ' / ' + pair.denominator + ', ' + result.count + ' valid pairs' }
    return { ...result, field: field.column, label: field.column, aggregation, note: result.count.toLocaleString() + ' valid rows' }
  })
  if (revenue && profit && role !== 'Employee') {
    const margin = pairedMargin(rows, revenue.column, profit.column)
    if (margin.value !== null) cards.splice(Math.min(2, cards.length), 0, { ...margin, field: null, label: 'Profit margin', aggregation: 'ratio of sums', note: margin.count.toLocaleString() + ' paired rows' })
  }
  return cards.slice(0, max)
}
