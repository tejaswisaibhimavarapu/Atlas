import { toFiniteNumber } from './analysis-core.mjs'

const blank = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
const round = (value, digits = 2) => Number.isFinite(value) ? Number(value.toFixed(digits)) : null

/** Group filtered records and rank segments by a numeric measure. Pareto shares use non-negative values only. */
export function analyzeSegments(rows, dimension, measure, options = {}) {
  const limit = Math.max(1, Math.min(100, Number(options.limit) || 20))
  if (!Array.isArray(rows) || !dimension || !measure || dimension === measure) return { dimension, measure, groups: [], lowest: null, allGroupCount: 0, validRows: 0, excludedRows: 0, total: 0, paretoEligible: false, message: 'Select distinct dimension and measure fields.' }
  const groups = new Map()
  const weighting = options.weighting
  const averageDigits = weighting || options.unit === 'fraction' ? 8 : 2
  let validRows = 0
  let excludedRows = 0
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || (!weighting && blank(row[measure]))) { excludedRows++; continue }
    const denominator = weighting ? toFiniteNumber(row[weighting.denominator]) : null
    const numerator = weighting ? toFiniteNumber(row[weighting.numerator]) : null
    const value = weighting ? denominator > 0 && numerator !== null ? numerator / denominator : null : toFiniteNumber(row[measure])
    if (value === null) { excludedRows++; continue }
    const label = blank(row[dimension]) ? '(Missing)' : String(row[dimension]).trim()
    const current = groups.get(label) ?? { label, total: 0, count: 0, weightedSum: 0, weight: 0, min: Infinity, max: -Infinity }
    current.total += value
    current.count++
    if (weighting) { current.weightedSum += numerator; current.weight += denominator }
    current.min = Math.min(current.min, value)
    current.max = Math.max(current.max, value)
    groups.set(label, current)
    validRows++
  }
  const sortBy = ['total', 'average', 'count'].includes(options.sortBy) ? options.sortBy : 'total'
  const average = (item) => weighting ? item.weightedSum / item.weight : item.total / item.count
  const ranked = [...groups.values()].filter((group) => group.count >= (options.minCount ?? 1)).sort((a, b) => {
    const av = sortBy === 'average' ? average(a) : sortBy === 'count' ? a.count : a.total
    const bv = sortBy === 'average' ? average(b) : sortBy === 'count' ? b.count : b.total
    return bv - av || b.total - a.total || a.label.localeCompare(b.label)
  })
  const total = [...groups.values()].reduce((sum, group) => sum + group.total, 0)
  const paretoEligible = [...groups.values()].every((group) => group.total >= 0) && total > 0
  let cumulative = 0
  const paretoBase = paretoEligible ? total : null
  const summarize = (group, rank, cumulativeShare) => ({
    label: group.label, count: group.count, total: round(group.total), average: round(average(group), averageDigits),
    min: round(group.min), max: round(group.max), share: paretoEligible ? round(group.total / paretoBase * 100) : null, cumulativeShare, rank,
  })
  const output = ranked.slice(0, limit).map((group, index) => {
    cumulative += group.total
    return summarize(group, index + 1, paretoEligible ? round(cumulative / paretoBase * 100) : null)
  })
  const lowest = ranked.length <= limit ? output.at(-1) ?? null : summarize(ranked.at(-1), ranked.length, null)
  return { dimension, measure, sortBy, groups: output, lowest, validRows, excludedRows, total: round(total), allGroupCount: groups.size, shownGroupCount: output.length, limit, paretoEligible, message: paretoEligible ? '' : 'Pareto contribution percentages are unavailable because the measure includes negative totals or its grand total is not positive.' }
}

export function exportSegmentAnalysisCsv(result) {
  const headers = ['Rank','Segment','Total','Rows','Average','Min','Max','Contribution %','Cumulative contribution %']
  const safeText = (value) => {
    const text = value == null ? '' : String(value)
    const protectedText = /^[\s]*[=+@-]/.test(text) ? `'${text}` : text
    return `"${protectedText.replace(/"/g, '""')}"`
  }
  const safeNumber = (value) => Number.isFinite(value) ? String(value) : ''
  const rows = result.groups.map((g) => [safeNumber(g.rank),safeText(g.label),safeNumber(g.total),safeNumber(g.count),safeNumber(g.average),safeNumber(g.min),safeNumber(g.max),safeNumber(g.share),safeNumber(g.cumulativeShare)])
  return [headers.map(safeText), ...rows].map(row => row.join(',')).join('\r\n')
}
