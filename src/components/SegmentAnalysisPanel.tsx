import { lazy, Suspense, useMemo, useState } from 'react'
import { analyzeSegments } from '../lib/segment-analysis.mjs'
import { formatSemanticValue, pairedMargin, type SemanticField } from '../lib/semantic-profile.mjs'
import { rowsToCsv } from '../lib/data-import'

const EvidenceVisual = lazy(() => import('./EvidenceVisual').then((module) => ({ default: module.EvidenceVisual })))
type Row = Record<string, unknown>
type Props = { rows: Row[]; columns: string[]; preferredDimensions: string[]; measures: SemanticField[] }

export function SegmentAnalysisPanel({ rows, columns, preferredDimensions, measures }: Props) {
  const [field, setField] = useState('')
  const [selection, setSelection] = useState('')
  const [ranking, setRanking] = useState<'total' | 'average' | 'count' | ''>('')
  const [smallGroups, setSmallGroups] = useState(false)
  const [limit, setLimit] = useState(20)
  const measure = measures.find(({ column }) => column === selection) ?? measures[0]
  const dimension = field || preferredDimensions.find((column) => column !== measure?.column) || ''
  const sortBy = ranking || (measure?.aggregation === 'average' ? 'average' : 'total')
  const minimum = smallGroups ? 1 : Math.max(2, Math.min(20, Math.ceil(rows.length * 0.001)))
  const profit = measures.find((item) => item.role === 'profit')?.column
  const includeProfit = measure?.role === 'revenue' && Boolean(profit)
  const result = useMemo(() => analyzeSegments(rows, dimension, measure?.column ?? '', { sortBy, limit, minCount: minimum, weighting: measure?.weighting, unit: measure?.unit }),
    [rows, dimension, measure, sortBy, limit, minimum])
  const table = useMemo(() => {
    const byLabel = new Map(result.groups.map(({ label }) => [label, [] as Row[]]))
    if (includeProfit) for (const row of rows) {
      const label = String(row[dimension] ?? '').trim() || '(Missing)'
      byLabel.get(label)?.push(row)
    }
    return result.groups.map((group) => {
      const summary = includeProfit && profit && measure ? pairedMargin(byLabel.get(group.label) ?? [], measure.column, profit) : null
      const value = sortBy === 'average' ? group.average : sortBy === 'count' ? group.count : group.total
      return { ...group, value, share: measure?.aggregation === 'sum' ? group.share : null, profit: summary?.count ? summary.profit : null, margin: summary?.value ?? null }
    })
  }, [result, includeProfit, rows, dimension, profit, measure, sortBy])
  const unit = sortBy === 'count' ? 'number' : measure?.weighting ? 'fraction' : measure?.unit ?? 'number'
  const eligible = columns.filter((column) => column !== measure?.column)
  const top = table[0]
  const weak = table.at(-1)
  const download = () => {
    const statistic = measure?.weighting ? 'Ratio of sums (fraction)' : 'Average'
    const rank = measure?.weighting && sortBy === 'average' ? 'Rank value (fraction)' : 'Rank value'
    const headers = ['Segment', rank, 'Valid rows', statistic, 'Total', 'Contribution %', 'Profit', 'Margin %']
    const csv = rowsToCsv(table.map((row) => ({
      'Segment': row.label, [rank]: row.value, 'Valid rows': row.count, [statistic]: row.average,
      'Total': measure?.aggregation === 'sum' ? row.total : null, 'Contribution %': row.share,
      'Profit': row.profit, 'Margin %': row.margin == null ? null : row.margin * 100,
    })), headers)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'atlas-segment-analysis.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="panel segment-analysis-panel" aria-labelledby="segment-title">
    <div className="panel-heading"><div><h2 id="segment-title">Segment performance &amp; contribution</h2>
      <p>Rank groups in the active view. Revenue comparisons include profit and margin when paired fields are available.</p></div>
      <button type="button" className="share-button" onClick={download} disabled={!table.length}>Export segment CSV</button></div>
    {!measure ? <p>No numeric measure is available for a segment comparison.</p> : <>
      <div className="segment-controls">
        <label>Segment by<select value={dimension} onChange={(event) => setField(event.target.value)}>
          <option value="">Choose a field</option>
          {[...new Set([...preferredDimensions, ...eligible])].filter((column) => column !== measure.column).map((column) => <option key={column}>{column}</option>)}
        </select></label>
        <label>Measure<select value={measure.column} onChange={(event) => { setSelection(event.target.value); setRanking(''); if (event.target.value === field) setField('') }}>
          {measures.map(({ column }) => <option key={column}>{column}</option>)}
        </select></label>
        <label>Rank by<select value={sortBy} onChange={(event) => {
          const value = event.target.value
          if (value === 'total' || value === 'average' || value === 'count') setRanking(value)
        }}><option value="total" disabled={measure.aggregation !== 'sum'}>Total</option><option value="average">{measure.weighting ? 'Ratio of sums' : 'Average'}</option><option value="count">Record count</option></select></label>
        <label>Show groups<select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>{[10, 20, 50, 100].map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      <label><input type="checkbox" checked={smallGroups} onChange={(event) => setSmallGroups(event.target.checked)} /> Include groups with fewer than {Math.max(2, Math.min(20, Math.ceil(rows.length * 0.001)))} observations</label>
      {top ? <>
        <p><strong>{top.label}</strong> leads the displayed groups at {formatSemanticValue(top.value, unit)} across {top.count.toLocaleString()} valid records.
          {weak && weak !== top && <> The lowest displayed group is <strong>{weak.label}</strong> at {formatSemanticValue(weak.value, unit)}.</>}</p>
        {table.length > 1 && <Suspense fallback={<p>Loading chart...</p>}><EvidenceVisual chartOnly title={(sortBy === 'count' ? 'Record count' : measure.column) + ' by ' + dimension} points={table.slice(0, 8)} unit={unit} /></Suspense>}
        <div className="workspace-table" tabIndex={0} aria-label="Scrollable segment metrics"><table>
          <thead><tr><th scope="col">Segment</th><th scope="col">Valid records</th><th scope="col">{measure.weighting ? "Ratio of sums" : "Average per record"}</th>
            {measure.aggregation === 'sum' && <><th scope="col">Total</th><th scope="col">Contribution</th></>}
            {includeProfit && <><th scope="col">Profit</th><th scope="col">Margin</th></>}</tr></thead>
          <tbody>{table.map((row) => <tr key={row.label}><th scope="row">{row.label}{row.count < 5 && <small> · small group</small>}</th>
            <td>{row.count.toLocaleString()}</td><td>{formatSemanticValue(row.average, measure.weighting ? 'fraction' : measure.unit)}</td>
            {measure.aggregation === 'sum' && <><td>{formatSemanticValue(row.total)}</td><td>{formatSemanticValue(row.share, 'percent')}</td></>}
            {includeProfit && <><td>{formatSemanticValue(row.profit)}</td><td>{formatSemanticValue(row.margin, 'fraction')}</td></>}</tr>)}</tbody>
        </table></div>
        <p className="segment-footnote">{table.length} of {result.allGroupCount} groups displayed. Contribution uses the full nonnegative measure total.
          Margin uses paired sums. Groups with fewer than five valid observations need particular care.</p>
      </> : <p role="status">{dimension ? 'No groups meet the current minimum size. Choose another field or explicitly include small groups.' : 'Choose a grouping field. This dataset has no reliable default group.'}</p>}
    </>}
  </section>
}
