import { useMemo, useState } from 'react'
import { compareGroups } from '../lib/group-comparison.mjs'
import type { DatasetRow } from '../lib/analysis'

type Props = { rows: DatasetRow[]; columns: string[]; numericColumns: string[] }
const format = (value: number | null) => value?.toLocaleString(undefined, { maximumFractionDigits: 4 }) ?? 'Undefined'

export function GroupComparisonPanel({ rows, columns, numericColumns }: Props) {
  const [selectedDimension, setDimension] = useState('')
  const [selectedMeasure, setMeasure] = useState('')
  const [groupA, setGroupA] = useState('')
  const [groupB, setGroupB] = useState('')
  const { dimensions, dimension, measure, groups, a, b, result } = useMemo(() => {
    const measure = numericColumns.includes(selectedMeasure) ? selectedMeasure : numericColumns[0] ?? ''
    const dimensions = columns.filter((column) => column !== measure)
    const dimension = dimensions.includes(selectedDimension)
      ? selectedDimension
      : dimensions.find((column) => !numericColumns.includes(column)) ?? dimensions[0] ?? ''
    const groups = dimension ? [...new Set(rows.map((row) => String(row[dimension] ?? '').trim() || '(Missing)'))].sort() : []
    const a = groups.includes(groupA) ? groupA : ''
    const b = groups.includes(groupB) ? groupB : ''
    return { dimensions, dimension, measure, groups, a, b, result: compareGroups(rows, dimension, measure, a, b) }
  }, [columns, numericColumns, rows, selectedDimension, selectedMeasure, groupA, groupB])

  if (!dimension || !measure) return null
  return (
    <section className="panel segment-analysis-panel" aria-labelledby="group-comparison-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">EXPLORATORY STATISTICS</p>
          <h2 id="group-comparison-title">Compare two groups</h2>
          <p>Compare the means of two groups in the currently filtered rows.</p>
        </div>
      </div>
      <div className="segment-controls">
        <label>Group field<select value={dimension} onChange={(event) => { setDimension(event.target.value); setGroupA(''); setGroupB('') }}>
          {dimensions.map((column) => <option key={column}>{column}</option>)}
        </select></label>
        <label>Measure<select value={measure} onChange={(event) => setMeasure(event.target.value)}>
          {numericColumns.map((column) => <option key={column}>{column}</option>)}
        </select></label>
        <label>Group A<select value={a} onChange={(event) => setGroupA(event.target.value)}>
          <option value="">Choose</option>
          {groups.filter((group) => group !== b).map((group) => <option key={group}>{group}</option>)}
        </select></label>
        <label>Group B<select value={b} onChange={(event) => setGroupB(event.target.value)}>
          <option value="">Choose</option>
          {groups.filter((group) => group !== a).map((group) => <option key={group}>{group}</option>)}
        </select></label>
      </div>
      {result.ok ? <>
        <div className="segment-summary">
          <div><small>{a} valid observations</small><strong>{result.counts.a}</strong></div>
          <div><small>{b} valid observations</small><strong>{result.counts.b}</strong></div>
          <div><small>{a} mean</small><strong>{format(result.summary.meanA)}</strong></div>
          <div><small>{b} mean</small><strong>{format(result.summary.meanB)}</strong></div>
        </div>
        <div className="role-detail">
          <h3>Mean difference (A &minus; B)</h3>
          <p>{format(result.summary.difference)}</p>
          {result.summary.bootstrapCI
            ? <p>95% percentile bootstrap interval [{result.summary.bootstrapCI.map(format).join(', ')}] from {result.samples.toLocaleString()} resamples.</p>
            : <p>The bootstrap interval is unavailable at this workload or numeric scale.</p>}
          <p>Cohen's d is {format(result.summary.cohensD)} using the pooled sample standard deviation.</p>
          <p>Welch t is {format(result.summary.welchT)} with {format(result.summary.welchDegreesFreedom)} approximate degrees of freedom.</p>
          <p>{result.excluded} rows had blank or invalid measures. {result.otherGroups} other observations belonged to unselected groups.</p>
          {result.smallSample && <p>Interpret with care. At least one group has fewer than 20 valid observations.</p>}
        </div>
      </> : <p className="segment-warning">{result.error}</p>}
      <p className="segment-footnote">The bootstrap assumes independent observations within and between groups. Skew, dependence and selection effects can affect coverage. These measures describe observed differences and cannot isolate causal effects.</p>
    </section>
  )
}
