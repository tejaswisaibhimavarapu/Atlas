import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatSemanticValue } from '../lib/semantic-profile.mjs'

export type EvidencePoint = { label: string; value: number; count: number; profit?: number | null; margin?: number | null; share?: number | null; average?: number }
type Props = { title: string; points: EvidencePoint[]; unit: string; timeline?: boolean; chartOnly?: boolean }

export function EvidenceVisual({ title, points, unit, timeline, chartOnly }: Props) {
  const format = (value: number) => formatSemanticValue(value, unit)
  const financial = points.some((row) => row.profit != null)
  const shares = points.some((row) => row.share != null)
  const Chart = timeline ? LineChart : BarChart
  return <figure className="evidence-visual">
    <figcaption>{title}</figcaption>
    <div className="evidence-plot" aria-label={title}>
      <ResponsiveContainer width="100%" height={220} minWidth={0}>
        <Chart data={points} accessibilityLayer margin={{ left: 0, right: 12, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={12} />
          <YAxis width={64} tick={{ fontSize: 11 }} tickFormatter={format} domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
          <Tooltip formatter={(value) => format(Number(value))} />
          {timeline ? <Line dataKey="value" name={title} stroke="#15765c" strokeWidth={2} isAnimationActive={false} /> : <Bar dataKey="value" name={title} fill="#15765c" isAnimationActive={false} />}
        </Chart>
      </ResponsiveContainer>
    </div>
    {!chartOnly && <details><summary>Data table</summary><div className="workspace-table">
      <table><thead><tr><th scope="col">{timeline ? 'Month' : 'Group'}</th><th scope="col">Value</th><th scope="col">Valid rows</th>{shares && <th scope="col">Contribution</th>}{financial && <><th scope="col">Profit</th><th scope="col">Margin</th></>}</tr></thead>
        <tbody>{points.map((point) => <tr key={point.label}><th scope="row">{point.label}</th><td>{format(point.value)}</td><td>{point.count.toLocaleString()}</td>{shares && <td>{formatSemanticValue(point.share ?? null, 'percent')}</td>}{financial && <><td>{formatSemanticValue(point.profit ?? null)}</td><td>{formatSemanticValue(point.margin ?? null, 'fraction')}</td></>}</tr>)}</tbody>
      </table>
    </div></details>}
  </figure>
}
