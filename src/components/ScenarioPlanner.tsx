import { pairedMargin } from '../lib/semantic-profile.mjs'
import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { compareStrategies, summarizeScenario } from '../lib/scenario-planner.mjs'
import type { DatasetRow } from '../lib/analysis'

const initialStrategies = [
  { name: 'Strategy A', growth: 5, growthRange: 5, costRate: 60, costRange: 5, fixedCost: 0, investment: 0 },
  { name: 'Strategy B', growth: 10, growthRange: 8, costRate: 65, costRange: 7, fixedCost: 0, investment: 0 },
]
const assumptionFields = [
  { key: 'growth', label: 'Revenue change (%)', min: -100 },
  { key: 'growthRange', label: 'Revenue range (± percentage points)', min: 0, max: 100 },
  { key: 'costRate', label: 'Variable cost (% of revenue)', min: 0, max: 100 },
  { key: 'costRange', label: 'Cost range (± percentage points)', min: 0, max: 100 },
  { key: 'fixedCost', label: 'Period fixed costs', min: 0 },
  { key: 'investment', label: 'Period investment', min: 0 },
] as const
const format = (value: number | null) => value === null ? 'Unavailable' : value.toLocaleString(undefined, { maximumFractionDigits: 2 })
const axisFormat = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })

export function ScenarioPlanner({ rows, numericColumns, costColumn, profitColumn }: { rows: DatasetRow[]; numericColumns: string[]; costColumn?: string; profitColumn?: string }) {
  const [selected, setSelected] = useState('')
  const [chosenRate, setBaselineRate] = useState<number | null>(null)
  const [baselineFixed, setBaselineFixed] = useState(0)
  const [strategies, setStrategies] = useState(initialStrategies)
  const metric = numericColumns.includes(selected) ? selected : numericColumns.find((name) => /sales|revenue/i.test(name)) ?? numericColumns[0] ?? ''
  const baseline = useMemo(() => summarizeScenario(rows, metric), [rows, metric])
  const recordedProfit = useMemo(() => profitColumn ? summarizeScenario(rows, profitColumn) : null, [rows, profitColumn])
  const recordedMargin = useMemo(() => profitColumn && metric ? pairedMargin(rows, metric, profitColumn) : null, [rows, metric, profitColumn])
  const observed = useMemo(() => costColumn && metric ? pairedMargin(rows, metric, costColumn) : null, [rows, metric, costColumn])
  const observedRate = observed?.count === baseline.count && observed.value !== null && observed.value >= 0 && observed.value <= 1
    ? Math.round(observed.value * 10000) / 100 : null
  const baselineRate = chosenRate ?? observedRate ?? 60
  const rateSource = chosenRate !== null ? 'User-entered'
    : observedRate !== null ? 'Observed ' + costColumn + ' / ' + metric : 'Illustrative 60% default'
  const result = compareStrategies(baseline.total, baselineRate, baselineFixed, strategies)
  const cases = result?.strategies.flatMap((item) => item.cases) ?? []
  const chartRows = ['Worst', 'Base', 'Best'].map((caseName) => ({
    caseName,
    ...Object.fromEntries(cases.filter((item) => item.caseName === caseName).map((item) => [item.name, item.profit])),
  }))

  function exportCsv() {
    if (!result) return
    const header = 'Strategy,Case,Recorded revenue,Modeled baseline variable cost %,Modeled baseline fixed cost,Modeled baseline profit,Revenue change %,Variable cost %,Fixed cost,Investment,Projected revenue,Projected variable cost,Projected total cost,Projected profit,Projected margin %,Profit change vs modeled baseline,Incremental ROI %,Break-even revenue,Recorded profit,Recorded paired margin %'
    const lines = result.strategies.flatMap((strategy) => [...strategy.cases, ...strategy.sensitivity.flat()]).map((item) => [
      item.name, item.caseName, baseline.total, baselineRate, baselineFixed, result.baselineProfit, item.revenueGrowth,
      item.variableCostRate, item.fixedCost, item.investment, item.revenue, item.variableCost, item.totalCost,
      item.profit, item.margin, item.profitChange, item.investmentRoi, item.breakEvenRevenue,
      recordedProfit?.count ? recordedProfit.total : null,
      recordedMargin?.value != null ? recordedMargin.value * 100 : null,
    ].join(','))
    const url = URL.createObjectURL(new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'atlas-scenario-comparison.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!numericColumns.length) return <section className="panel scenario-panel"><p>A revenue or sales measure is required for financial scenarios. You can review a field role in Data Quality.</p></section>
  return (
    <section className="panel scenario-panel" aria-labelledby="scenario-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">ASSUMPTION-BASED PROJECTIONS</p>
          <h2 id="scenario-title">Business impact scenario planner</h2>
          <p>Compare two strategies using a revenue measure from the active filtered rows. Use the same currency and period for all inputs.</p>
        </div>
      </div>
      <div className="scenario-controls">
        <label>Baseline revenue measure<select value={metric} onChange={(event) => setSelected(event.target.value)}>
          {numericColumns.map((column) => <option key={column}>{column}</option>)}
        </select></label>
        <label>Baseline variable cost (%)<input type="number" min={0} max={100} value={baselineRate} onChange={(event) => setBaselineRate(Number(event.target.value))} /></label>
        <label>Baseline fixed costs<input type="number" min={0} value={baselineFixed} onChange={(event) => setBaselineFixed(Number(event.target.value))} /></label>
      </div>
      <p className="detail-footnote">Baseline cost assumption · {rateSource}.{chosenRate === null && observedRate !== null && ' Verify that the recorded cost represents variable costs.'}</p>
      <p>Recorded {metric} <strong>{format(baseline.count ? baseline.total : null)}</strong> across {baseline.count.toLocaleString()} valid rows.
        {' '}Recorded profit <strong>{format(recordedProfit?.count ? recordedProfit.total : null)}</strong>.
        {' '}Recorded profit margin <strong>{recordedMargin?.value != null ? format(recordedMargin.value * 100) + '%' : 'Unavailable'}</strong>
        {recordedMargin?.value != null && ' across ' + recordedMargin.count.toLocaleString() + ' paired rows'}.</p>
      {result && <p>Modeled baseline profit <strong>{format(result.baselineProfit)}</strong>. Projected profit changes use this baseline.</p>}
      <div className="scenario-results">
        {cases.filter(({ caseName }) => caseName === 'Base').map((item) => <article key={item.name}>
          <small>{item.name} &#183; Base case</small><strong>{format(item.profit)} profit</strong><span>{format(item.breakEvenRevenue)} break-even revenue</span>
        </article>)}
      </div>
      <p>Try a revenue-growth strategy versus a cost-efficiency strategy. Enter the one-time investment and compare how each changes base-case profit.</p>
      <button type="button" className="text-button" onClick={() => setStrategies([
        { ...initialStrategies[0], growth: 10, costRate: Math.min(100, baselineRate + 2) },
        { ...initialStrategies[1], growth: 2, costRate: Math.max(0, baselineRate - 5) },
      ])}>Load growth vs. efficiency example</button>
      <div className="scenario-strategies">
        {strategies.map((strategy, index) => {
          const input = ({ key, label, min, ...bounds }: typeof assumptionFields[number]) => <label key={key}>{label}
            <input type="number" min={min} {...bounds} value={strategy[key]} onChange={(event) => {
              const value = Number(event.target.value)
              setStrategies((previous) => previous.map((item, i) => i === index ? { ...item, [key]: value } : item))
            }} />
          </label>
          return <fieldset key={strategy.name}>
            <legend>{strategy.name}</legend>
            <div className="scenario-controls">{assumptionFields.filter(({ key }) => ['growth', 'costRate', 'investment'].includes(key)).map(input)}</div>
            <details><summary>Advanced costs and uncertainty</summary>
              <div className="scenario-controls">{assumptionFields.filter(({ key }) => !['growth', 'costRate', 'investment'].includes(key)).map(input)}</div>
            </details>
          </fieldset>
        })}
      </div>
      {result ? <>
        <h3>Projected profit by case</h3><p>The base case uses your central assumptions. Worst and best cases apply the ranges in Advanced costs and uncertainty.</p>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={chartRows} accessibilityLayer>
            <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="caseName" />
            <YAxis domain={[(minimum: number) => Math.min(0, minimum), (maximum: number) => Math.max(0, maximum)]} tickFormatter={axisFormat.format} />
            <Tooltip formatter={(value) => format(Number(value))} /><Legend />
            <Bar dataKey="Strategy A" isAnimationActive={false} fill="#227c73" /><Bar dataKey="Strategy B" isAnimationActive={false} fill="#5d6fbd" />
          </BarChart>
        </ResponsiveContainer>
        <div className="scenario-table-wrap"><table>
          <caption>Comparison at the configured assumptions</caption>
          <thead><tr><th scope="col">Strategy</th><th scope="col">Case</th><th scope="col">Projected revenue</th><th scope="col">Total cost</th><th scope="col">Projected profit</th><th scope="col">Margin %</th><th scope="col">Profit change vs. modeled baseline</th><th scope="col">Incremental ROI %</th><th scope="col">Break-even revenue</th></tr></thead>
          <tbody>{cases.map((item) => <tr key={item.name + item.caseName}>
            <th scope="row">{item.name}</th><td>{item.caseName}</td><td>{format(item.revenue)}</td><td>{format(item.totalCost)}</td>
            <td>{format(item.profit)}</td><td>{format(item.margin)}</td><td>{format(item.profitChange)}</td><td>{format(item.investmentRoi)}</td><td>{format(item.breakEvenRevenue)}</td>
          </tr>)}</tbody>
        </table></div>
        {result.strategies.map((strategy) => <details key={strategy.name}>
          <summary>{strategy.name} profit sensitivity</summary>
          <div className="scenario-table-wrap"><table>
            <caption>Profit across revenue growth and variable cost rates</caption>
            <thead><tr><th scope="col">Revenue change</th>{strategy.costLevels.map((rate, index) => <th key={index} scope="col">Cost {format(rate)}%</th>)}</tr></thead>
            <tbody>{strategy.sensitivity.map((row, index) => <tr key={index}><th scope="row">{format(strategy.growthLevels[index])}%</th>{row.map((item, column) => <td key={column}>{format(item.profit)}</td>)}</tr>)}</tbody>
          </table></div>
        </details>)}
        <button className="share-button" onClick={exportCsv}>Export scenario comparison CSV</button>
      </> : <p role="status">Select a measure with a positive total and enter assumptions within the ranges shown.</p>}
      <p className="audit-footnote">Best and worst cases move both rates to favorable and unfavorable limits. Incremental ROI divides profit change versus baseline by period investment. Break-even revenue covers fixed cost and investment after variable cost. These are arithmetic projections from your assumptions. They do not estimate the probability of any outcome.</p>
    </section>
  )
}
