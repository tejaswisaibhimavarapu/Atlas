import { performance } from 'node:perf_hooks'
import { readFile } from 'node:fs/promises'
import { answerDeterministically, buildDeterministicContext } from '../src/lib/ai-analysis.mjs'

const rows = [
  { Region: 'West', Category: 'Office', Sales: 100, Profit: 10, Quantity: 2, 'Order Date': '2024-01-05' },
  { Region: 'East', Category: 'Tech', Sales: 300, Profit: 50, Quantity: 4, 'Order Date': '2024-01-15' },
  { Region: 'West', Category: 'Tech', Sales: 250, Profit: 40, Quantity: 3, 'Order Date': '2024-02-02' },
  { Region: 'East', Category: 'Office', Sales: 150, Profit: 20, Quantity: 2, 'Order Date': '2024-02-12' },
]

const configuredCases = JSON.parse(await readFile(new URL('../tests/ai-evaluation-cases.json', import.meta.url), 'utf8'))
const expectedById = {
  'total-sales': { sum: 800, count: 4, columns: ['Sales'] },
  'total-profit': { sum: 120, count: 4, columns: ['Profit'] },
  'highest-region-sales': { groups: { East: 450, West: 350 }, selected: 'East', selectedTotal: 450, columns: ['Region', 'Sales'] },
  'lowest-region-sales': { groups: { East: 450, West: 350 }, selected: 'West', selectedTotal: 350, columns: ['Region', 'Sales'] },
  'average-sales': { average: 200, count: 4, columns: ['Sales'] },
  'monthly-sales': { monthly: { '2024-01': 400, '2024-02': 400 }, columns: ['Order Date', 'Sales'] },
  'maximum-sales': { maximum: 300, count: 4, columns: ['Sales'] },
  'minimum-profit': { minimum: 10, count: 4, columns: ['Profit'] },
  'missing-values': { missing: {}, columns: ['Region', 'Category', 'Sales', 'Profit', 'Quantity', 'Order Date'] },
  'sales-outliers': { outliers: { Sales: 0 }, columns: ['Sales'] },
  'sales-profit-correlation': { correlation: 1, pairedRows: 4, columns: ['Sales', 'Profit'] },
  'region-average-sales': { groups: { East: 450, West: 350 }, columns: ['Region', 'Sales'] },
  'trend-by-date': { monthly: { '2024-01': 400, '2024-02': 400 }, columns: ['Order Date', 'Sales'] },
}

const additionalCases = [
  { id: 'filtered-sum', question: 'What is the total Sales where Region = "East"?', expected: { sum: 450, count: 2, columns: ['Sales', 'Region'] }, filters: [{ column: 'Region', operator: 'equals', value: 'East', matchedRows: 2 }] },
  { id: 'filtered-average', question: 'Average Profit where Region = West', expected: { average: 25, count: 2, columns: ['Profit', 'Region'] } },
  { id: 'unknown-filter', question: 'Total Sales where Territory = West', mustAbstain: true },
  { id: 'ambiguous-filter', question: 'What is the total Sales in East?', mustAbstain: true },
  { id: 'group-average', question: 'Show average Sales by Region.', expected: { groups: { East: 225, West: 175 }, columns: ['Region', 'Sales'] } },
  { id: 'rank-by-average', question: 'Which Region has the highest average Sales?', rows: [{ Region: 'East', Sales: 100 }, { Region: 'East', Sales: 100 }, { Region: 'West', Sales: 150 }], expected: { selected: 'West', selectedAverage: 150, columns: ['Region', 'Sales'] } },
  { id: 'unknown-measure-single-column', question: 'What is the total Cost?', rows: [{ Sales: 10 }], mustAbstain: true },
  { id: 'unsupported-multi-filter', question: 'Total Sales where Region = East and Category = Office', mustAbstain: true },
  { id: 'unsupported-monthly-average', question: 'What are the monthly average Sales?', mustAbstain: true },
  { id: 'forecast-with-group', question: 'Forecast total Sales by Region.', mustAbstain: true },
  { id: 'ambiguous-correlation', question: 'What is the correlation?', mustAbstain: true },
  { id: 'ambiguous-trend', question: 'Show the monthly trend.', mustAbstain: true },
  { id: 'invalid-correlation-fields', question: 'What is the correlation between Cost and Margin?', mustAbstain: true },
  { id: 'invalid-measure-field', question: 'What is the average Cost?', mustAbstain: true },
  { id: 'invalid-date-field', question: 'Show Sales by Unknown Date.', mustAbstain: true },
  { id: 'invalid-operation-category', question: 'What is the average Region?', mustAbstain: true },
  { id: 'small-dataset-correlation', question: 'What is the correlation between Sales and Profit?', mustAbstain: true, rows: rows.slice(0, 2) },
  { id: 'empty-dataset', question: 'What is the total Sales?', mustAbstain: true, rows: [] },
  { id: 'null-safe-average', question: 'What is the average Sales?', mustAbstain: false, rows: [{ Sales: 10 }, { Sales: null }, { Sales: 20 }], expected: { average: 15, count: 2, columns: ['Sales'] } },
  { id: 'missing-value-count', question: 'Which fields contain missing values?', mustAbstain: false, rows: [{ Sales: 10, Region: 'East' }, { Sales: null, Region: '' }], expected: { missing: { Sales: 1, Region: 1 }, columns: ['Sales', 'Region'] } },
  { id: 'outlier-count', question: 'Are there outliers in Sales?', mustAbstain: false, rows: [{ Sales: 1 }, { Sales: 2 }, { Sales: 3 }, { Sales: 4 }, { Sales: 100 }], expected: { outliers: { Sales: 1 }, columns: ['Sales'] } },
  { id: 'minimum-sales', question: 'What is the minimum Sales value?', mustAbstain: false, expected: { minimum: 100, count: 4, columns: ['Sales'] } },
  { id: 'maximum-profit', question: 'What is the maximum Profit value?', mustAbstain: false, expected: { maximum: 50, count: 4, columns: ['Profit'] } },
  { id: 'invalid-follow-up', question: 'Which one was lowest?', mustAbstain: true },
  { id: 'unsupported-follow-up', question: 'And which one was lowest?', mustAbstain: true },
  { id: 'negative-values', question: 'What is the total Profit?', mustAbstain: false, rows: [{ Profit: -10 }, { Profit: 25 }, { Profit: -5 }], expected: { sum: 10, count: 3, columns: ['Profit'] } },
  { id: 'mixed-date-formats', question: 'What are the monthly Sales totals?', mustAbstain: false, rows: [{ Sales: 10, Date: '2024-01-05' }, { Sales: 20, Date: 'January 15, 2024' }, { Sales: 30, Date: '2024-02-01' }], expected: { monthly: { '2024-01': 30, '2024-02': 30 }, columns: ['Date', 'Sales'] } },
  { id: 'zero-variance-correlation', question: 'What is the correlation between Sales and Profit?', mustAbstain: true, rows: [{ Sales: 1, Profit: 2 }, { Sales: 1, Profit: 3 }, { Sales: 1, Profit: 4 }] },
  { id: 'wrong-units-still-evidence-based', question: 'What is the total Sales in USD?', mustAbstain: false, expected: { sum: 800, count: 4, columns: ['Sales'] } },
  { id: 'conflicting-values-invalid-excluded', question: 'What is the average Sales?', mustAbstain: true, rows: [{ Sales: 10 }, { Sales: 'conflicting' }, { Sales: 20 }] },
  { id: 'ambiguous-group-comparison', question: 'Compare Sales and Profit by Region.', mustAbstain: true },
  { id: 'duplicate-header-proof', question: 'What is the total Sales?', mustAbstain: false, rows: [{ Sales: 10, Sales_2: 5 }, { Sales: 20, Sales_2: 7 }], expected: { sum: 30, count: 2, columns: ['Sales'] } },
]

const cases = configuredCases.map((testCase) => ({ ...testCase, expected: expectedById[testCase.id] })).concat(additionalCases)
const tolerance = 1e-9
const failures = []
const results = []

function closeEnough(actual, expected) {
  return typeof actual === 'number' && Math.abs(actual - expected) <= tolerance
}

function assertValues(actual, expected, path = 'values') {
  if (expected === undefined) return []
  if (typeof expected === 'number') return closeEnough(actual, expected) ? [] : [`${path}: expected ${expected}, got ${actual}`]
  if (typeof expected === 'string' || typeof expected === 'boolean' || expected === null) return actual === expected ? [] : [`${path}: expected ${expected}, got ${actual}`]
  if (Array.isArray(expected)) return expected.every((value, index) => closeEnough(actual?.[index], value)) ? [] : [`${path}: numeric array mismatch`]
  return Object.entries(expected).flatMap(([key, value]) => assertValues(actual?.[key], value, `${path}.${key}`))
}

for (const testCase of cases) {
  const fixture = testCase.rows ?? rows
  const start = performance.now()
  const context = buildDeterministicContext(fixture)
  const result = answerDeterministically({ rows: fixture, context, question: testCase.question, fileName: 'offline-fixture.csv' })
  const latencyMs = performance.now() - start
  const expectedKind = testCase.mustAbstain ? 'abstain' : 'answer'
  const expectedValues = testCase.expected ? Object.fromEntries(Object.entries(testCase.expected).filter(([key]) => key !== 'columns')) : undefined
  const errors = assertValues(result.evidence?.values, expectedValues)
  const routingCorrect = result.kind === expectedKind
  const schemaValid = typeof result.answer === 'string' && Array.isArray(result.evidence?.columns)
    && typeof result.evidence?.calculation === 'string'
  const grounded = expectedKind === 'answer' ? Boolean(schemaValid && /source:/i.test(result.answer)
    && result.evidence.columns.length && result.evidence.columns.every((column) => context.columnNames.includes(column))
    && (testCase.expected?.columns ?? []).every((column) => result.evidence.columns.includes(column))
    && (!testCase.filters || JSON.stringify(result.evidence.filters) === JSON.stringify(testCase.filters))) : null
  const numericalCorrect = expectedValues ? errors.length === 0 : null
  const unsupportedHandled = testCase.mustAbstain ? result.kind === 'abstain' && !result.evidence?.values : null
  const passed = [routingCorrect, schemaValid, grounded, numericalCorrect, unsupportedHandled].every((value) => value !== false)
  results.push({ id: testCase.id, passed, routingCorrect, schemaValid, grounded, numericalCorrect, unsupportedHandled, latencyMs, errors })
  if (!passed) failures.push(testCase.id)
}

const rate = (key) => {
  const eligible = results.filter((result) => result[key] !== null)
  return { correct: eligible.filter((result) => result[key]).length, cases: eligible.length }
}
const latencies = results.map((result) => result.latencyMs).sort((a, b) => a - b)
const metrics = {
  numericalCorrectness: rate('numericalCorrect'), intentRouting: rate('routingCorrect'),
  evidenceGrounding: rate('grounded'), abstention: rate('unsupportedHandled'), schemaValidity: rate('schemaValid'),
  latencyMs: { median: latencies[Math.ceil(latencies.length * 0.5) - 1], p95: latencies[Math.ceil(latencies.length * 0.95) - 1] },
}
if (process.argv.includes('--json')) console.log(JSON.stringify({ suite: 'deterministic', metrics, results }, null, 2))
else {
  for (const result of results) console.log(result.passed ? 'PASS ' + result.id : 'FAIL ' + result.id + ' ' + JSON.stringify(result))
  console.log('Offline AI evaluation: ' + (cases.length - failures.length) + '/' + cases.length + ' cases passed.')
  console.log(JSON.stringify(metrics))
}
if (failures.length) process.exitCode = 1
