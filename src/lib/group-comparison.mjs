import { toFiniteNumber } from './analysis-core.mjs'

const missing = (value) => value == null || (typeof value === 'string' && !value.trim())
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
function quantile(sorted, proportion) {
  const index = (sorted.length - 1) * proportion
  const lower = Math.floor(index)
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower)
}
const median = (values) => quantile([...values].sort((a, b) => a - b), 0.5)
const sampleVariance = (values, center) => values.reduce((sum, value) => sum + (value - center) ** 2, 0) / (values.length - 1)

function seeded(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function bootstrapDifference(a, b, samples, seed) {
  const random = seeded(seed)
  const resampledMean = (values) => {
    let sum = 0
    for (let i = 0; i < values.length; i += 1) sum += values[Math.floor(random() * values.length)]
    return sum / values.length
  }
  const differences = Array.from({ length: samples }, () => resampledMean(a) - resampledMean(b)).sort((x, y) => x - y)
  return [quantile(differences, 0.025), quantile(differences, 0.975)]
}

/** Descriptive effect sizes, Welch's statistic and an independent-groups percentile bootstrap. */
export function compareGroups(rows, dimension, measure, groupA, groupB, options = {}) {
  if (!Array.isArray(rows) || !dimension || !measure || dimension === measure || !groupA || !groupB || groupA === groupB) {
    return { ok: false, error: 'Choose a dimension, numeric measure, and two distinct groups.' }
  }
  const a = []
  const b = []
  let excluded = 0
  let otherGroups = 0
  for (const row of rows) {
    const value = toFiniteNumber(row?.[measure])
    if (value === null) { excluded += 1; continue }
    const label = missing(row[dimension]) ? '(Missing)' : String(row[dimension]).trim()
    if (label === groupA) a.push(value)
    else if (label === groupB) b.push(value)
    else otherGroups += 1
  }
  const counts = { a: a.length, b: b.length }
  if (a.length < 3 || b.length < 3) {
    return { ok: false, error: 'Each group needs at least 3 valid observations.', counts: { ...counts, excluded } }
  }

  const meanA = mean(a)
  const meanB = mean(b)
  const varianceA = sampleVariance(a, meanA)
  const varianceB = sampleVariance(b, meanB)
  const difference = meanA - meanB
  if (![meanA, meanB, varianceA, varianceB, difference].every(Number.isFinite)) {
    return { ok: false, error: 'The group statistics exceed the supported numeric range.', counts: { ...counts, excluded } }
  }
  const termA = varianceA / a.length
  const termB = varianceB / b.length
  const varianceSum = termA + termB
  const standardError = Math.sqrt(varianceSum)
  const welchDegreesFreedom = standardError
    ? 1 / ((termA / varianceSum) ** 2 / (a.length - 1) + (termB / varianceSum) ** 2 / (b.length - 1))
    : null
  const pooledSd = Math.sqrt((a.length - 1) / (a.length + b.length - 2) * varianceA + (b.length - 1) / (a.length + b.length - 2) * varianceB)
  const desiredSamples = Number.isFinite(options.samples) ? Math.max(500, Math.min(10000, Math.floor(options.samples))) : 2000
  const affordableSamples = Math.min(desiredSamples, Math.floor(5_000_000 / (a.length + b.length)))
  const samples = affordableSamples >= 500 ? affordableSamples : 0
  const seed = Number.isFinite(options.seed) ? options.seed : 1337
  const bootstrapCI = samples ? bootstrapDifference(a, b, samples, seed) : null
  const finite = (value) => Number.isFinite(value) ? value : null
  return {
    ok: true, dimension, measure, groupA, groupB, samples, excluded, otherGroups, counts,
    smallSample: a.length < 20 || b.length < 20,
    summary: {
      meanA, meanB, medianA: median(a), medianB: median(b), difference,
      relativeDifference: meanB !== 0 ? finite(difference / Math.abs(meanB) * 100) : null,
      welchT: standardError ? finite(difference / standardError) : null,
      welchDegreesFreedom,
      cohensD: pooledSd ? finite(difference / pooledSd) : null,
      bootstrapCI: bootstrapCI?.every(Number.isFinite) ? bootstrapCI : null,
      sdA: Math.sqrt(varianceA), sdB: Math.sqrt(varianceB),
    },
  }
}
