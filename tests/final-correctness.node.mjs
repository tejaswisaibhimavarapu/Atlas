import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBusinessContext, parseDate } from '../src/lib/analysis-core.mjs'
import { applyScope } from '../src/lib/analytics-scope.mjs'
import { analyticalAnswer, executePlan, planQuestion } from '../src/lib/analyst-planner.mjs'
import { applyQuestionScope, resolveQuestionScope } from '../src/lib/question-scope.mjs'
import { buildKpis, profileSemantics } from '../src/lib/semantic-profile.mjs'
import { campaignFixture, operationsFixture, retailFixture } from './fixtures/analyst-fixtures.mjs'

const complete = { mode: 'complete' }
const fixtures = Object.fromEntries(Object.entries({ retail: retailFixture(), campaign: campaignFixture(), operations: operationsFixture() })
  .map(([key, rows]) => {
    const context = buildBusinessContext(rows)
    return [key, { rows, context, profile: profileSemantics(context, rows) }]
  }))
const sum = (rows, column) => rows.reduce((total, row) => total + row[column], 0)
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' differs from ' + expected)

function ask(key, question, dashboard = complete, previous) {
  const { rows, profile, context } = fixtures[key]
  const scope = resolveQuestionScope(question, rows, profile, dashboard, previous)
  if (scope.reason) return { scope }
  const selected = applyQuestionScope(applyScope(rows, dashboard), scope.filters)
  const plan = planQuestion(scope.question, profile, previous, 'Analyst')
  assert.ok(plan, 'No plan for ' + question)
  const scopedContext = scope.filters.length || dashboard.mode !== 'complete' ? buildBusinessContext(selected) : context
  const result = analyticalAnswer(plan, executePlan(plan, { rows: selected, context: scopedContext, profile }), { role: 'Analyst', fileName: key, rows: selected.length })
  return { scope, result, selected, values: result.findings[0]?.values }
}

const east = fixtures.retail.rows.filter((row) => row.Region === 'East')
const salesCases = [
  ['complete sales', 'What are total sales?', fixtures.retail.rows, 'sum'],
  ['East shorthand', 'What are total sales for East?', east, 'sum'],
  ['East region suffix', 'What are total sales in the East region?', east, 'sum'],
  ['West region suffix', 'What are sales from the West region?', fixtures.retail.rows.filter((row) => row.Region === 'West'), 'sum'],
  ['East average', 'What is the average sales in East?', east, 'average'],
  ['category and region', 'What are sales for Technology and East?', east.filter((row) => row.Category === 'Technology'), 'sum'],
  ['customer segment alias', 'What are sales for Corporate customers?', fixtures.retail.rows.filter((row) => row.Segment === 'Corporate'), 'sum'],
  ['named year', 'What were sales during 2024?', fixtures.retail.rows.filter((row) => row['Order Date'].startsWith('2024')), 'sum'],
  ['inclusive ISO interval', 'What are total sales between 2024-01-11 and 2024-02-11?', fixtures.retail.rows.filter((row) => row['Order Date'] >= '2024-01-11' && row['Order Date'] <= '2024-02-11'), 'sum'],
  ['strict percentage threshold in combined scope', 'What are total sales for East in 2024 with Discount > 20%?', east.filter((row) => row.Discount > 0.20 && row['Order Date'].startsWith('2024')), 'sum'],
  ['inclusive percentage threshold', 'What are total sales for East with Discount >= 20%?', east.filter((row) => row.Discount >= 0.20), 'sum'],
  ['minimum', 'What is the lowest Sales?', fixtures.retail.rows, 'minimum'],
  ['maximum', 'What is the maximum Sales?', fixtures.retail.rows, 'maximum'],
]
for (const [name, question, expected, operation] of salesCases) {
  test(name, () => {
    const response = ask('retail', question)
    assert.equal(response.selected.length, expected.length)
    const expectedValue = operation === 'minimum' ? Math.min(...expected.map((r) => r.Sales)) : operation === 'maximum' ? Math.max(...expected.map((r) => r.Sales))
      : sum(expected, 'Sales') / (operation === 'average' ? expected.length : 1)
    close(response.values[operation], expectedValue)
  })
}

test('known retail references, scoped discount average and paired profit margin agree with independent sums', () => {
  close(sum(fixtures.retail.rows, 'Sales'), 4_243_661.25)
  close(sum(east, 'Sales'), 1_407_123.75)
  close(ask('retail', 'What is the average Discount in East?').values.average, sum(east, 'Discount') / east.length)
  const paired = east.filter((row) => row.Profit !== '')
  const expectedMargin = sum(paired, 'Profit') / sum(paired, 'Sales')
  close(ask('retail', 'What is the profit margin for East?').values.ratio, expectedMargin)
  close(ask('retail', 'How can I improve profit margin in the East region?').values.ratio, expectedMargin)
})

test('scope conflicts, unknown values, impossible dates, and unsupported restrictions block a full-scope answer', () => {
  assert.match(ask('retail', 'Total sales for East?', { mode: 'filtered', category: { column: 'Region', value: 'West' } }).scope.reason, /conflict on Region/)
  assert.match(ask('retail', 'Total sales for East and West?', complete).scope.reason, /conflict on Region/)
  assert.match(ask('retail', 'Total sales with Discount > 20% and Discount <= 20%?', complete).scope.reason, /conflict on Discount/)
  assert.match(ask('retail', 'Total sales for Atlantis?').scope.reason, /could not match/)
  assert.match(ask('retail', 'Total sales during 2024-02-30?').scope.reason, /valid date range/)
  assert.match(ask('retail', 'Total sales after 2024-02-11?').scope.reason, /unsupported/)
  assert.match(ask('retail', 'Total sales Discount > 20%?').scope.reason, /State the range/)
})

test('week and year boundaries are deterministic in UTC', () => {
  assert.equal(parseDate('1/1/2024')?.toISOString(), '2024-01-01T00:00:00.000Z')
  assert.equal(parseDate('2024-01-01T02:15:00')?.toISOString(), '2024-01-01T02:15:00.000Z')
  assert.equal(parseDate('2024-01-01T02:15:00+05:30')?.toISOString(), '2023-12-31T20:45:00.000Z')
  assert.equal(parseDate('2024-02-30'), null)
})

test('signed anchor contents can inherit or explicitly replace question filters without expanding unrelated requests', () => {
  const initial = ask('retail', 'Total sales for East?')
  const previous = { ...initial.result.anchor, aggregation: 'sum', restrictions: initial.scope.filters }
  close(ask('retail', 'And what is the average?', complete, previous).values.average, sum(east, 'Sales') / east.length)
  const west = fixtures.retail.rows.filter((row) => row.Region === 'West')
  close(ask('retail', 'What about West?', complete, previous).values.sum, sum(west, 'Sales'))
  close(ask('retail', 'What are total sales?', complete, previous).values.sum, sum(fixtures.retail.rows, 'Sales'))
})

for (const [key, noun, id] of [
  ['retail', 'customers', 'Customer ID'], ['retail', 'orders', 'Order ID'], ['retail', 'products', 'Product ID'],
  ['campaign', 'campaigns', 'Campaign ID'], ['operations', 'tickets', 'TicketRef'],
]) {
  test('distinct count of ' + noun + ' uses the saved identifier and scoped rows', () => {
    const selected = key === 'retail' ? east : fixtures[key].rows
    const scopedSuffix = key === 'retail' ? ' in East' : ''
    const result = ask(key, 'How many ' + noun + ' are there' + scopedSuffix + '?')
    assert.equal(result.values.distinct, new Set(selected.map((row) => row[id])).size)
    assert.deepEqual(result.result.evidence.columns, [id])
  })
}

test('row counts, unavailable identifiers, rankings and shares have distinct semantics', () => {
  assert.equal(ask('retail', 'How many records are there in East?').values.count, east.length)
  assert.match(ask('operations', 'How many customers do we have?').result.answer, /recognized identifier/)
  assert.equal(ask('retail', 'Which region has the lowest Sales?').result.findings[0].low, 'South')
  assert.match(ask('retail', 'What is the percentage of total Sales by Region?').result.answer, /of the scoped total/)
  const average = ask('retail', 'What are average sales by region?').result.findings[0]
  assert.equal(average.title, 'Average Sales by Region')
  assert.equal(average.table.find(({ label }) => label === 'East').value, Number((sum(east, 'Sales') / east.length).toFixed(2)))
})

test('lowest rank can lie beyond the displayed group limit', () => {
  const rows = Array.from({ length: 125 }, (_, index) => ({ 'Campaign ID': 'CMP-' + index, Sales: index + 1 }))
  const context = buildBusinessContext(rows)
  const profile = profileSemantics(context, rows)
  const [fact] = executePlan(planQuestion('Which campaign has the lowest sales?', profile, null, 'Analyst'), { rows, profile, context })
  assert.equal(fact.low, 'CMP-0')
  assert.equal(fact.values.lowest, 1)
  assert.ok(fact.table.some(({ label }) => label === fact.low))
})

test('direct and improvement CTR agree with the KPI, campaign groups and scoped campaign totals', () => {
  const { rows, profile } = fixtures.campaign
  const expected = sum(rows, 'Clicks') / sum(rows, 'Impressions')
  close(buildKpis(rows, profile, 'Analyst').find((kpi) => kpi.label === 'CTR').value, expected)
  for (const question of ['What is CTR?', 'What does CTR mean?', 'How can I improve CTR?', 'What is the average CTR?']) {
    const response = ask('campaign', question)
    close(response.values.ratio, expected)
    assert.match(response.result.findings[0].calculation, /Clicks.*Impressions/)
  }
  const explicit = ask('campaign', 'What is the arithmetic average CTR?')
  close(explicit.values['arithmetic-average'], sum(rows, 'CTR') / rows.length)
  assert.notEqual(explicit.values['arithmetic-average'], expected)
  close(ask('campaign', 'What is CTR for CMP-X10?').values.ratio, rows[0].Clicks / rows[0].Impressions)
  close(ask('campaign', 'What is the overall conversion rate?').values.ratio, sum(rows, 'Conversions') / sum(rows, 'Clicks'))
  close(ask('campaign', 'What is the total advertising spend?').values.sum, sum(rows, 'Spend'))
  const ranking = ask('campaign', 'Which campaign has the highest CTR?').result.findings[0]
  assert.equal(ranking.top, [...rows].sort((a, b) => b.CTR - a.CTR)[0]['Campaign ID'])
  assert.match(ranking.action, /percentage points/)
  const meanByChannel = ask('campaign', 'Compare arithmetic average CTR by Channel').result.findings[0]
  const search = rows.filter((row) => row.Channel === 'Search')
  assert.match(meanByChannel.title, /Arithmetic average/)
  assert.equal(meanByChannel.table.find(({ label }) => label === 'Search').value, Number((sum(search, 'CTR') / search.length).toFixed(8)))
  const weak = ask('campaign', 'Which campaigns are underperforming?').result.findings[0]
  assert.equal(weak.low, [...rows].sort((a, b) => a.CTR - b.CTR)[0]['Campaign ID'])
  assert.match(weak.action, /creative and audience targeting/)
})

test('customer acquisition cost needs explicit acquisition spend and includes spend from periods with zero acquisitions', () => {
  const rows = [
    { 'Acquisition Spend': 200, 'New Customers': 4, Spend: 800 },
    { 'Acquisition Spend': 50, 'New Customers': 0, Spend: 350 },
    { 'Acquisition Spend': 100, 'New Customers': 6, Spend: 650 },
  ]
  const context = buildBusinessContext(rows)
  const profile = profileSemantics(context, rows)
  const [fact] = executePlan(planQuestion('What is customer acquisition cost?', profile, null, 'Analyst'), { rows, profile, context })
  assert.deepEqual(fact.values, { ratio: 35, numerator: 350, denominator: 10, count: 3 })
  assert.deepEqual(fact.columns, ['Acquisition Spend', 'New Customers'])
  assert.equal(ask('campaign', 'What is customer acquisition cost?').result.kind, 'abstain')
})

test('invalid weight pairs are excluded throughout; monetary discounts remain additive', () => {
  const rows = [
    { CTR: .5, Clicks: 1, Impressions: 2, Discount: .1, 'Discount Amount': 4 },
    { CTR: .1, Clicks: 2, Impressions: 20, Discount: .2, 'Discount Amount': 9 },
    { CTR: 1, Clicks: 10, Impressions: 0, Discount: .3, 'Discount Amount': 11 },
    { CTR: .9, Clicks: 4, Impressions: -1, Discount: .2, 'Discount Amount': 6 },
  ]
  const context = buildBusinessContext(rows)
  const profile = profileSemantics(context, rows)
  const facts = (question) => executePlan(planQuestion(question, profile, null, 'Analyst'), { rows, profile, context })
  close(buildKpis(rows, profile, 'Analyst').find((kpi) => kpi.label === 'CTR').value, 3 / 22)
  close(facts('What is CTR?')[0].values.ratio, 3 / 22)
  assert.equal(facts('What is total Discount Amount?')[0].values.sum, 30)
  assert.match(planQuestion('What is total discount?', profile, null, 'Analyst').reason, /meaningful total/)
  assert.match(planQuestion('What is total discount?', profile, null, 'Analyst').reason, /total Discount Amount/)
})

for (const concept of ['customer satisfaction', 'customer retention', 'employee productivity', 'marketing effectiveness', 'customer acquisition cost', 'inventory turnover', 'delivery performance', 'churn', 'future performance']) {
  test('unsupported concept asks for evidence without substituting revenue: ' + concept, () => {
    const response = ask('retail', 'How can I improve ' + concept + '?')
    assert.equal(response.result.kind, 'abstain')
    assert.deepEqual(response.result.findings, [])
    assert.match(response.result.answer, /(?:cannot directly measure|forecast requires)/)
  })
}

test('unfamiliar schema still supports operational summaries and warehouse comparisons', () => {
  assert.equal(ask('operations', 'What are the most important operational findings?').result.kind, 'analysis')
  assert.equal(ask('operations', 'How can operational performance be improved?').result.kind, 'analysis')
  assert.equal(ask('operations', 'Compare Processing Minutes across warehouses.').result.findings[0].columns[0], 'Warehouse')
  assert.equal(ask('operations', 'Which location is underperforming?').result.findings[0].columns[0], 'Warehouse')
  assert.equal(ask('operations', 'What trends are visible?').result.findings[0].table.length, 5)
})
