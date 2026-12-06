import { formatMetricValue, isLikelyIdentifier } from './analysis-core.mjs'
import { isPiiValue } from './pii-guard.mjs'

export const sensitiveColumnPattern = /(?:ssn|social[ _-]?security|password|passcode|secret|token|api[ _-]?key|credit[ _-]?card|card[ _-]?number|iban|bank[ _-]?account|date[ _-]?of[ _-]?birth|medical|health|diagnosis|e[ _-]?mail|phone|address)/i

const priorities = {
  Executive: ['quality', 'metric', 'trend', 'association'],
  Manager: ['metric', 'trend', 'quality', 'association'],
  Analyst: ['association', 'quality', 'trend', 'metric'],
  Employee: ['quality', 'metric'],
}
const depthLimit = { Quick: 3, Standard: 5, Deep: 8 }
const guidance = {
  quality: 'Review blank and duplicate records with the data owner before relying on totals.',
  metric: 'Confirm the measure definition and verify the number against the underlying records before acting.',
  trend: 'Check whether the observed months cover comparable activity and reporting periods.',
  association: 'Investigate confounders and data collection before considering an intervention.',
}

export function buildEvidenceCatalog(context, rows, role, keyCheck) {
  // Scan all rows, but only columns eligible for outbound aggregate facts.
  const eligible = new Set(context.numericStats.slice(0, 24).map(({ column }) => column))
  for (const item of context.monthlyTrends.slice(0, 12)) eligible.add(item.dateColumn)
  for (const column of eligible) if (sensitiveColumnPattern.test(column) || isLikelyIdentifier(column.replace(/([a-z])([A-Z])/g, '$1 $2')) || isPiiValue(column)) eligible.delete(column)
  for (const row of rows) {
    for (const column of eligible) {
      const value = row[column]
      if ((value !== null && typeof value === 'object') || isPiiValue(value)) eligible.delete(column)
    }
  }

  const items = []
  const add = (category, columns, calculation, values) => {
    if (Object.values(values).every(Number.isFinite)) items.push({ id: `e${items.length + 1}`, category, columns, calculation, values })
  }
  add('quality', [], 'Dataset quality counts', { rows: context.rows, fields: context.columns, blankCells: context.missingCells, exactDuplicateRows: context.duplicateRows })
  if (keyCheck?.keyColumns.length) {
    add('quality', keyCheck.keyColumns, 'Business-key quality counts', { repeatedKeys: keyCheck.duplicateRows, rowsMissingKeys: keyCheck.missingKeyRows })
  }
  for (const stat of context.numericStats.slice(0, 24)) {
    if (eligible.has(stat.column) && stat.count >= 3) {
      add('metric', [stat.column], 'Sum and mean across valid numeric observations', { sum: stat.sum, mean: stat.average, validRows: stat.count })
    }
  }
  for (const trend of context.monthlyTrends.slice(0, 12)) {
    if (eligible.has(trend.measure) && eligible.has(trend.dateColumn)) {
      const months = trend.months.filter((month) => month.count >= 3)
      if (months.length >= 2) {
        const first = months[0]
        const last = months.at(-1)
        add('trend', [trend.dateColumn, trend.measure], 'First and last eligible monthly totals', {
          [first.month]: first.total, [last.month]: last.total, firstValidRows: first.count, lastValidRows: last.count,
        })
      }
    }
  }
  for (const pair of context.correlations) {
    if (eligible.has(pair.x) && eligible.has(pair.y)) {
      add('association', [pair.x, pair.y], 'Pearson correlation across paired observations', { r: pair.correlation, pairedRows: pair.pairedRows })
    }
  }
  const order = priorities[role] ?? priorities.Analyst
  // Round-robin by category so deeper briefs include different types of evidence.
  const buckets = order.map((category) => items.filter((item) => item.category === category))
  const catalog = []
  for (let i = 0; buckets.some((bucket) => i < bucket.length); i += 1) {
    for (const bucket of buckets) if (bucket[i]) catalog.push(bucket[i])
  }
  return catalog.slice(0, 24)
}

export function buildRankingRequest(catalog, role, depth, purpose = null) {
  const limit = depthLimit[depth]
  // Fixed labels and aggregate values only. Column names, filenames, questions and cells stay local.
  const candidates = catalog.map(({ id, category, values }) => ({ id, category, values }))
  const ids = candidates.map(({ id }) => id)
  return {
    contents: JSON.stringify({ task: purpose ? 'Rank verified findings and optionally select companion analyses. Only the server can execute the candidate operations.' : 'Select and order evidence IDs for this persona. Prefer a mix of useful categories. Return only the requested JSON object.', purpose, role, limit, candidates }),
    responseJsonSchema: {
      type: 'object',
      properties: { evidenceIds: { type: 'array', items: { type: 'string', enum: ids }, minItems: 1, maxItems: limit } },
      required: ['evidenceIds'],
      additionalProperties: false,
    },
  }
}

export function validateRanking(text, catalog, depth) {
  if (typeof text !== 'string' || text.length > 1024) return null
  let payload
  try { payload = JSON.parse(text) } catch { return null }
  const ids = payload?.evidenceIds
  if (!Array.isArray(ids) || Object.keys(payload).length !== 1 || !ids.length || ids.length > depthLimit[depth] || new Set(ids).size !== ids.length) return null
  const byId = new Map(catalog.map((item) => [item.id, item]))
  const selection = ids.map((id) => byId.get(id))
  return selection.every(Boolean) ? selection : null
}

export async function groundedBrief({ catalog, role, depth, fileName, rank, timeoutMs = 7500, purpose = null }) {
  let selected = catalog.slice(0, depthLimit[depth])
  let origin = 'deterministic'
  let fallback = null
  if (rank && catalog.length) {
    const request = buildRankingRequest(catalog, role, depth, purpose)
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(() => controller.abort(new Error('Gemini ranking timed out')), timeoutMs)
    // Race the deadline as well as forwarding cancellation to the transport.
    let onAbort
    const deadline = new Promise((_, reject) => {
      onAbort = () => reject(signal.reason)
      signal.addEventListener('abort', onAbort, { once: true })
    })
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const text = await Promise.race([rank(request, signal), deadline])
          const ranked = validateRanking(text, catalog, depth)
          if (ranked) { selected = ranked; origin = 'hybrid' } else fallback = 'invalid-response'
          break
        } catch (error) {
          if (signal.aborted || attempt || ![429, 500, 502, 503, 504].includes(Number(error?.status))) throw error
          await Promise.race([new Promise((resolve) => setTimeout(resolve, 250)), deadline])
        }
      }
    } catch {
      fallback = signal.aborted ? 'timeout' : 'service-error'
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
    }
  }
  const facts = selected.map((item) => {
    const scope = item.columns.length ? ` (${item.columns.join(', ')})` : ''
    const values = Object.entries(item.values).map(([label, value]) => `${label}: ${formatMetricValue(value)}`).join(', ')
    return `- [${item.id}] ${item.calculation}${scope}: ${values}`
  })
  const actions = [...new Set(selected.map((item) => item.category))].map((category) => {
    const refs = selected.filter((item) => item.category === category).map((item) => item.id).join(', ')
    return `- [${refs}] ${guidance[category]}`
  })
  return {
    origin, fallback, findings: selected,
    answer: [
      `### ${role} brief`,
      fallback ? 'Gemini ranking was unavailable. Atlas selected the evidence locally.' : '',
      '### Verified findings', facts.join('\n'),
      '### Suggested checks', actions.join('\n'),
      'These summaries are descriptive. Associations do not establish causation.',
      role === 'Employee' ? 'This dataset does not establish an individual work assignment.' : '',
      `Source: ${fileName}; saved dataset and listed evidence fields.`,
    ].filter(Boolean).join('\n\n'),
  }
}
