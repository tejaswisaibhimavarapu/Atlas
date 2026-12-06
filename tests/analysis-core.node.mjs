import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { isInsecureSessionSecret } from '../src/lib/security-config.mjs'
import {
  analyzeRows,
  buildBusinessContext,
  buildHistogram,
  calculateCorrelations,
  calculateCategoricalSummary,
  calculateMissingPatterns,
  countDuplicateKeys,
  detectDateOrderIssues,
  countDuplicateRows,
  detectOutliers,
  toFiniteNumber,
} from '../src/lib/analysis-core.mjs'

const fixture = [
  { Region: 'West', Sales: 100, Profit: 10, 'Order Date': '2024-01-05', 'Order ID': 'A-1' },
  { Region: 'East', Sales: 300, Profit: 50, 'Order Date': '2024-01-15', 'Order ID': 'A-2' },
  { Region: 'West', Sales: 250, Profit: 40, 'Order Date': '2024-02-02', 'Order ID': 'A-3' },
  { Region: 'East', Sales: 150, Profit: 20, 'Order Date': '2024-02-12', 'Order ID': 'A-4' },
]

test('number parsing rejects ambiguous thousands/decimal punctuation', () => {
  assert.equal(toFiniteNumber('1,250.50'), 1250.5)
  assert.equal(toFiniteNumber('(1,250.50)'), -1250.5)
  assert.equal(toFiniteNumber('12.5%'), 12.5)
  assert.equal(toFiniteNumber('1,2'), null)
  assert.equal(toFiniteNumber('1 250'), 1250)
  assert.equal(toFiniteNumber('12,34,567'), 1234567)
  assert.equal(toFiniteNumber('12 34 567'), 1234567)
  assert.equal(toFiniteNumber('1 2'), null)
  assert.equal(toFiniteNumber(''), null)
  assert.equal(toFiniteNumber(false), null)
})

test('analytics return deterministic totals and missingness', () => {
  const analysis = analyzeRows(fixture)
  assert.equal(analysis.rows, 4)
  assert.equal(analysis.numericStats.find((item) => item.column === 'Sales')?.sum, 800)
  assert.equal(analysis.numericStats.find((item) => item.column === 'Profit')?.sum, 120)
  assert.equal(analysis.qualityScore, 100)
  assert.equal(analyzeRows([]).qualityScore, 0)
})

test('small missing-cell counts do not round completeness up to 100%', () => {
  const rows = Array.from({ length: 9994 }, (_, index) => ({ A: index, B: index === 0 ? null : 'present' }))
  const result = analyzeRows(rows)
  assert.equal(result.missingCells, 1)
  assert.equal(result.qualityScore, 99.99)
})

test('date-order checks report later dates that precede earlier event dates', () => {
  const result = detectDateOrderIssues([
    { 'Order Date': '2024-01-02', 'Ship Date': '2024-01-04' },
    { 'Order Date': '2024-02-05', 'Ship Date': '2024-02-01' },
    { 'Order Date': '2024-03-01', 'Ship Date': null },
  ], 'Order Date', 'Ship Date')
  assert.equal(result.comparedRows, 2)
  assert.equal(result.violationRows, 1)
  assert.equal(result.examples[0].rowNumber, 3)
  const context = buildBusinessContext([
    { 'Order Date': '2024-01-02', 'Ship Date': '2024-01-04', Sales: 10 },
    { 'Order Date': '2024-02-05', 'Ship Date': '2024-02-01', Sales: 20 },
  ])
  assert.equal(context.dateOrderIssues[0].violationRows, 1)
})

test('numeric distribution statistics use interpolated quartiles and population standard deviation', () => {
  const stat = analyzeRows([{ Value: 1 }, { Value: 2 }, { Value: 3 }, { Value: 4 }]).numericStats[0]
  assert.equal(stat.average, 2.5)
  assert.equal(stat.median, 2.5)
  assert.equal(stat.q1, 1.75)
  assert.equal(stat.q3, 3.25)
  assert.equal(stat.standardDeviation, Math.sqrt(1.25))
  assert.equal(stat.count, 4)
  assert.equal(stat.skewness, 0)
  assert.equal(stat.kurtosis, -1.36)
  assert.equal(stat.variance, 1.25)
  assert.equal(stat.mode, 1)
})

test('distribution and missingness helpers return reproducible summaries', () => {
  const rows = [{ Segment: 'A', Value: 1 }, { Segment: 'A', Value: null }, { Segment: 'B', Value: 3 }]
  assert.deepEqual(calculateMissingPatterns(rows), [
    { pattern: '00', count: 2, percentage: 0.67 },
    { pattern: '01', count: 1, percentage: 0.33 },
  ])
  assert.deepEqual(calculateCategoricalSummary(rows, 'Segment'), [
    { label: 'A', count: 2 },
    { label: 'B', count: 1 },
  ])
})

test('field overrides force intended numeric/categorical/date treatment', () => {
  const rows = [
    { Code: '001', Value: '10', DateText: '2024-01-01' },
    { Code: '002', Value: '20', DateText: '2024-01-02' },
    { Code: '003', Value: '30', DateText: '2024-01-03' },
  ]
  const analysis = analyzeRows(rows, { Code: 'numeric', DateText: 'categorical' })
  assert.ok(analysis.numericStats.some((item) => item.column === 'Code'))
  assert.ok(!analysis.numericStats.some((item) => item.column === 'DateText'))
  const context = buildBusinessContext(rows, { Code: 'numeric' })
  assert.equal(context.fieldProfiles.find((item) => item.column === 'Code')?.confidence, 'user-set')
  const allInvalid = buildBusinessContext([{ Weird: 'x' }, { Weird: 'y' }], { Weird: 'numeric' })
  assert.equal(allInvalid.fieldProfiles[0].type, 'numeric')
  assert.equal(allInvalid.numericStats.some((item) => item.column === 'Weird'), false)
})

test('exact duplicate detection ignores key order but distinguishes absent from explicit null fields', () => {
  assert.equal(countDuplicateRows([{ Region: 'West', Sales: 100 }, { Sales: 100, Region: 'West' }, { Region: 'East', Sales: 100 }]), 1)
  assert.equal(countDuplicateRows([{ A: 1 }, { A: 1, B: null }]), 0)
})

test('business key duplicates are case/space normalized and missing keys are separated', () => {
  const result = countDuplicateKeys([
    { Order: 'A-1', Store: 'North' },
    { Order: ' a-1 ', Store: 'NORTH' },
    { Order: '', Store: 'North' },
    { Store: 'North' },
  ], ['Order', 'Store'])
  assert.equal(result.duplicateRows, 1)
  assert.equal(result.missingKeyRows, 2)
})

test('IQR outlier and histogram calculations are stable', () => {
  assert.equal(detectOutliers([{ X: 10 }, { X: 11 }, { X: 12 }, { X: 13 }, { X: 14 }, { X: 1000 }], 'X').count, 1)
  const histogram = buildHistogram([{ X: 1 }, { X: 2 }, { X: 3 }, { X: 4 }, { X: 5 }], 'X', 2)
  assert.equal(histogram.reduce((sum, bin) => sum + bin.value, 0), 5)
  assert.deepEqual(buildHistogram([{ X: 7 }, { X: 7 }], 'X'), [{ label: '7', value: 2 }])
})

test('Pearson correlation uses paired rows and reports the expected direction', () => {
  const correlations = calculateCorrelations([{ X: 1, Y: 2 }, { X: 2, Y: 4 }, { X: 3, Y: 6 }, { X: 4, Y: null }], ['X', 'Y'])
  assert.equal(correlations.length, 1)
  assert.equal(correlations[0].correlation, 1)
  assert.equal(correlations[0].pairedRows, 3)
})

test('AI context fixture contains the exact known values needed to evaluate answers', () => {
  const context = buildBusinessContext(fixture)
  assert.equal(context.numericStats.find((item) => item.column === 'Sales')?.sum, 800)
  assert.equal(context.numericStats.find((item) => item.column === 'Profit')?.sum, 120)
  assert.equal(context.fieldProfiles.find((item) => item.column === 'Sales')?.missingRate, 0)
  const regionSales = context.groupedInsights.find((item) => item.dimension === 'Region' && item.measure === 'Sales')
  assert.ok(regionSales)
  assert.equal(regionSales.groups.find((item) => item.label === 'East')?.total, 450)
  assert.equal(regionSales.groups.find((item) => item.label === 'West')?.total, 350)
  assert.ok(context.monthlyTrends.some((item) => item.dateColumn === 'Order Date' && item.measure === 'Sales'))
})


test('production configuration rejects known placeholder session secrets', () => {
  assert.equal(isInsecureSessionSecret('replace-with-a-long-random-secret'), true)
  assert.equal(isInsecureSessionSecret('atlas-development-secret-change-me'), true)
  assert.equal(isInsecureSessionSecret('this-is-a-real-random-secret-value-123456'), false)
})

test('AI evaluation cases are well-formed and cover unsupported questions', async () => {
  const path = new URL('./ai-evaluation-cases.json', import.meta.url)
  const cases = JSON.parse(await readFile(path, 'utf8'))
  assert.ok(cases.length >= 20)
  assert.equal(new Set(cases.map((item) => item.id)).size, cases.length)
  assert.ok(cases.every((item) => typeof item.question === 'string' && Array.isArray(item.mustMention) && typeof item.mustAbstain === 'boolean'))
  assert.ok(cases.filter((item) => item.mustAbstain).length >= 3)
})
