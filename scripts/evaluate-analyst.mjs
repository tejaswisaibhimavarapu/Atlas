import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { buildBusinessContext } from '../src/lib/analysis-core.mjs'
import { analyticalAnswer, executePlan, planQuestion } from '../src/lib/analyst-planner.mjs'
import { applyScope, validateScope } from '../src/lib/analytics-scope.mjs'
import { buildKpis, profileSemantics, semanticDimensions } from '../src/lib/semantic-profile.mjs'
import { campaignFixture, operationsFixture, retailFixture } from '../tests/fixtures/analyst-fixtures.mjs'

function prepare(rows) {
  const context = buildBusinessContext(rows)
  return { rows, context, profile: profileSemantics(context, rows) }
}
const retail = prepare(retailFixture())
const campaign = prepare(campaignFixture())
const operations = prepare(operationsFixture())
function ask(question, dataset = retail, previous, role = 'Manager') {
  const plan = planQuestion(question, dataset.profile, previous, role)
  if (!plan) return { kind: 'unsupported', findings: [] }
  return analyticalAnswer(plan, executePlan(plan, dataset), { rows: dataset.rows.length, role, fileName: 'synthetic.csv' })
}
const total = (rows, field) => rows.reduce((sum, row) => sum + Number(row[field] || 0), 0)
const near = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-6, actual + ' versus ' + expected)
const fact = (answer, operation) => answer.findings.find((item) => item.operation === operation)
const regionTotals = Object.fromEntries(['Central','East','South','West'].map((label) => [label, total(retail.rows.filter((row) => row.Region === label), 'Sales')]))
const strong = Object.keys(regionTotals).sort((a, b) => regionTotals[b] - regionTotals[a])[0]
const weak = Object.keys(regionTotals).sort((a, b) => regionTotals[a] - regionTotals[b])[0]
const region = ask('Which region contributes the most?', retail, { measure: 'Sales' })
const checks = [
  ['summary and priorities', () => {
    const result = ask('Analyze this dataset and tell me the most important findings.')
    assert.equal(result.intent, 'summary')
    assert.ok(result.findings.length >= 4)
    assert.equal(fact(result, 'quality').values.exactDuplicateRows, 1)
    near(fact(result, 'metric').values.sum, total(retail.rows, 'Sales'))
  }],
  ['sales improvement uses multiple operations', () => {
    const result = ask('How can I improve my sales?')
    assert.equal(result.intent, 'improvement')
    assert.ok(['metric','segments','trend','margin','relationship'].every((operation) => fact(result, operation)))
    const group = fact(result, 'segments')
    assert.ok(group.action.includes(group.top) && group.action.includes(group.low) && group.action.includes('record count'))
    assert.ok(result.answer.includes('[' + group.id + ']') && result.answer.includes('hypotheses'))
  }],
  ['profitability improvement selects verified metric', () => {
    const result = ask('What should I do to increase profitability?')
    assert.equal(fact(result, 'metric').columns[0], 'Profit')
    near(fact(result, 'metric').values.sum, total(retail.rows, 'Profit'))
    assert.equal(fact(result, 'margin').columns.length, 2)
  }],
  ['poorly performing regions rank the right endpoints', () => {
    const answer = ask('Which regions are performing poorly?')
    const group = fact(answer, 'segments')
    assert.equal(group.low, weak)
    assert.equal(group.top, strong)
    assert.ok(Math.abs(group.values.lowest - regionTotals[weak]) < 0.011)
    assert.ok(group.action.includes(weak))
  }],
  ['high sales low profit compares peer metrics', () => {
    const result = ask('Which product categories generate high sales but low profits?')
    assert.equal(result.intent, 'tradeoff')
    const group = fact(result, 'segments')
    assert.deepEqual(group.columns, ['Category', 'Sales', 'Profit'])
    assert.ok(group.weak.includes('Furniture'))
    assert.ok(group.action.includes('Furniture'))
    for (const row of group.table) {
      const records = retail.rows.filter((item) => item.Category === row.label)
      near(row.value, Math.round(total(records, 'Sales') * 100) / 100)
      near(row.profit, total(records, 'Profit'))
    }
  }],
  ['discount and profitability use paired row margins', () => {
    const result = ask('Are higher discounts associated with lower profitability?')
    const r = fact(result, 'relationship')
    const pairs = retail.rows.filter((row) => row.Profit !== '').map((row) => [row.Discount, row.Profit / row.Sales])
    const mean = (k) => pairs.reduce((sum, pair) => sum + pair[k], 0) / pairs.length
    const mx = mean(0), my = mean(1)
    const cov = pairs.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0)
    const sx = pairs.reduce((sum, [x]) => sum + (x - mx) ** 2, 0)
    const sy = pairs.reduce((sum, [, y]) => sum + (y - my) ** 2, 0)
    near(r.values.correlation, Math.round(cov / Math.sqrt(sx * sy) * 100) / 100)
    assert.equal(r.values.pairedRows, pairs.length)
    assert.ok(r.action.includes('controlled pilot'))
  }],
  ['customer segments use named business dimension', () => {
    const group = fact(ask('Which customer segments contribute most to revenue?'), 'segments')
    assert.equal(group.columns[0], 'Segment')
    assert.equal(group.values.highestCount, retail.rows.filter((row) => row.Segment === group.top).length)
  }],
  ['risks and opportunities include quality checks', () => {
    const result = ask('What are the major risks and opportunities in this business?')
    assert.ok(fact(result, 'quality') && result.findings.some((item) => item.action))
    assert.equal(result.kind, 'analysis')
  }],
  ['compare across regions', () => {
    const group = fact(ask('Compare sales performance across regions.'), 'segments')
    assert.equal(group.columns[0], 'Region')
    assert.equal(group.top, strong)
  }],
  ['monthly trend compares observed periods', () => {
    const trend = fact(ask('What trends can you identify over time?'), 'trend')
    assert.ok(trend.table.length >= 2 && trend.table.length <= 12)
    for (const row of trend.table) near(row.value, total(retail.rows.filter((item) => item['Order Date'].startsWith(row.label)), 'Sales'))
  }],
  ['quality checks identify affected columns', () => {
    const item = fact(ask('What are the main data quality problems?'), 'quality')
    assert.equal(item.values.blankCells, retail.rows.filter((row) => row.Profit === '').length)
    assert.ok(item.action.includes('Profit'))
  }],
  ['executive summary with actions', () => {
    const result = ask('Give me an executive summary with actionable recommendations.', retail, null, 'Executive')
    assert.ok(result.findings.filter((item) => item.action).length > 1)
    assert.ok(result.findings.filter((item) => item.operation === 'segments').length <= 2)
  }],
  ['scalar total and conversational contribution', () => {
    const first = ask('What are my total sales?')
    near(first.evidence.values.sum, total(retail.rows, 'Sales'))
    const next = ask('Which region contributes the most to that?', retail, first.anchor)
    assert.equal(next.anchor.top, strong)
    assert.equal(next.anchor.measure, 'Sales')
  }],
  ['explain the leader with volume and value', () => {
    const response = ask('Why is that region performing better?', retail, region.anchor)
    const focus = fact(response, 'focus')
    assert.ok(focus && focus.columns.includes('Region'))
    assert.equal(focus.values.count, retail.rows.filter((row) => row.Region === strong).length)
    near(focus.values.group, regionTotals[strong])
  }],
  ['improve the weakest region', () => {
    const result = ask('What should I do to improve the weakest region?', retail, region.anchor)
    const group = fact(result, 'segments')
    assert.equal(group.low, weak)
    assert.ok(group.action.includes(weak) && group.action.includes(strong))
  }],
  ['combined categorical numeric and date scope', () => {
    const scope = validateScope({ mode: 'filtered', category: { column: 'Region', value: 'East' }, number: { column: 'Sales', min: 120, max: 500 }, date: { column: 'Order Date', from: '2023-02-01', to: '2023-05-31' } }, new Set(retail.context.columnNames))
    const rows = applyScope(retail.rows, scope)
    const expected = retail.rows.filter((row) => row.Region === 'East' && row.Sales >= 120 && row.Sales <= 500 && row['Order Date'] >= '2023-02-01' && row['Order Date'] <= '2023-05-31')
    assert.equal(rows.length, expected.length)
    assert.ok(rows.length > 0)
    near(ask('What are my total sales?', prepare(rows)).evidence.values.sum, total(expected, 'Sales'))
    const sales = buildKpis(rows, retail.profile, 'Executive').find((item) => item.field === 'Sales')
    near(sales.value, total(expected, 'Sales'))
  }],
  ['marketing cost reduction selects spend', () => {
    const result = ask('How can we reduce spending and improve results?', campaign)
    if (result.kind === 'abstain') throw Error(result.answer)
    assert.ok(result.findings.length > 1)
    assert.equal(fact(result, 'metric').columns[0], 'Spend')
  }],
  ['weighted campaign click-through rate', () => {
    const expected = total(campaign.rows, 'Clicks') / total(campaign.rows, 'Impressions')
    const answer = ask('What is the average CTR?', campaign)
    near(fact(answer, 'weighted-rate').values.ratio, expected)
    const kpi = buildKpis(campaign.rows, campaign.profile, 'Analyst').find((item) => item.field === 'CTR')
    near(kpi.value, expected)
  }],
  ['weighted CTR stays consistent across segment comparisons', () => {
    const result = ask('Compare CTR across channels.', campaign)
    const groups = fact(result, 'segments')
    for (const point of groups.table) {
      const rows = campaign.rows.filter((row) => row.Channel === point.label)
      near(point.value, total(rows, 'Clicks') / total(rows, 'Impressions'))
    }
  }],
  ['variant wording for a sales opportunity', () => {
    const result = ask('What can we do to lift revenue?', retail)
    assert.equal(result.intent, 'improvement')
    near(fact(result, 'metric').values.sum, total(retail.rows, 'Sales'))
    assert.ok(fact(result, 'segments').action.includes('small pilot'))
  }],
  ['warehouse comparison uses unfamiliar schema', () => {
    const result = ask('Compare Processing Minutes across warehouses.', operations)
    const groups = fact(result, 'segments')
    assert.equal(groups.columns[0], 'Warehouse')
    assert.equal(groups.columns[1], 'Processing Minutes')
    for (const point of groups.table) {
      const rows = operations.rows.filter((row) => row.Warehouse === point.label)
      assert.ok(Math.abs(point.value - total(rows, 'Processing Minutes') / rows.length) < 0.011)
    }
  }],
  ['warehouse anomaly investigation', () => {
    const outliers = fact(ask('Investigate outliers in Processing Minutes.', operations), 'anomaly')
    assert.equal(outliers.values.count, 3)
    assert.ok(outliers.action.includes('original system'))
  }],
  ['absent business measure prompts a focused clarification', () => {
    const result = ask('How can I improve my sales?', operations)
    assert.equal(result.kind, 'abstain')
    assert.match(result.answer, /Processing Minutes|Units/)
  }],
  ['ambiguous measure prompts clarification', () => {
    assert.equal(ask('What is the average?').intent, 'clarify')
    assert.equal(ask('Compare total Sales and Profit by Region.').intent, 'clarify')
  }],
  ['unsupported forecasts and causal attribution', () => {
    assert.equal(ask('Forecast sales next quarter.').kind, 'unsupported')
    assert.equal(ask('Did discount cause more sales?').kind, 'unsupported')
  }],
  ['identifiers and rates have safe dashboard defaults', () => {
    assert.equal(retail.rows.length, 9994)
    assert.equal(retail.context.columns, 21)
    const cards = buildKpis(retail.rows, retail.profile, 'Analyst')
    assert.ok(!cards.some(({ field }) => /^(Row ID|Order ID|Product ID)$/.test(field ?? '')))
    assert.ok(!semanticDimensions(retail.profile).some((column) => / ID$|Name$/.test(column)))
    const discount = cards.find((item) => item.label === 'Discount')
    assert.equal(discount.aggregation, 'average')
    near(discount.value, total(retail.rows, 'Discount') / retail.rows.length)
  }],
]
const results = checks.map(([name, check]) => {
  const start = performance.now()
  try { check(); return { name, passed: true, ms: +(performance.now() - start).toFixed(2) } }
  catch (error) { return { name, passed: false, ms: +(performance.now() - start).toFixed(2), error: error.message } }
})
const passed = results.filter((item) => item.passed).length
console.log(JSON.stringify({ suite: 'analyst-acceptance', datasets: [retail, campaign, operations].map(({ context }) => ({ rows: context.rows, columns: context.columns })), passed, total: results.length, results }, null, 2))
if (passed !== results.length) process.exitCode = 1
