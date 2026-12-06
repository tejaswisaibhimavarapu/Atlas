import { lazy, Suspense, useMemo } from 'react'
import { analyzeSegments } from '../lib/segment-analysis.mjs'
import { formatSemanticValue, semanticDimensions, semanticMeasures, type Kpi, type SemanticField } from '../lib/semantic-profile.mjs'
import { parseDate, toFiniteNumber, type DatasetRow, type BusinessContext } from '../lib/analysis-core.mjs'
import type { EvidencePoint } from './EvidenceVisual'

const EvidenceVisual = lazy(() => import('./EvidenceVisual').then((module) => ({ default: module.EvidenceVisual })))
type Props = {
  rows: DatasetRow[]
  context: BusinessContext
  fields: SemanticField[]
  kpis: Kpi[]
  role: string
  onAsk: (question: string) => void
  onQuality: () => void
  onAggregationChange: (field: string, aggregation: string) => void
}

const headings: Record<string, string> = {
  Executive: 'Performance and priorities',
  Manager: 'Operational performance',
  Analyst: 'Data profile and measures',
  Employee: 'Workload and results',
}

export function WorkspaceOverview({ rows, context, fields, kpis, role, onAsk, onQuality, onAggregationChange }: Props) {
  const measures = useMemo(() => semanticMeasures(fields), [fields])
  const dimensions = useMemo(() => semanticDimensions(fields), [fields])
  const measure = role === 'Employee' ? measures.find((field) => field.role === 'quantity') ?? measures[0] : measures[0]
  const dimension = dimensions[0]
  const dates = new Set(fields.filter((field) => field.role === 'date').map((field) => field.column))
  const trend = context.monthlyTrends.find((item) => item.measure === measure?.column && dates.has(item.dateColumn))
  const weightedDate = trend?.dateColumn ?? [...dates][0]
  const numerator = measure?.weighting?.numerator
  const denominator = measure?.weighting?.denominator
  const weightedColumn = measure?.column
  const weightedTrend = (() => {
    if (!numerator || !denominator || !weightedColumn || !weightedDate || role === 'Manager') return []
    const months = new Map<string, { value: number; weight: number; count: number }>()
    for (const row of rows) {
      const date = parseDate(row[weightedDate])
      const value = toFiniteNumber(row[numerator])
      const weight = toFiniteNumber(row[denominator])
      if (!date || value === null || weight === null || weight <= 0) continue
      const month = date.toISOString().slice(0, 7)
      const bucket = months.get(month) ?? { value: 0, weight: 0, count: 0 }
      bucket.value += value
      bucket.weight += weight
      bucket.count += 1
      months.set(month, bucket)
    }
    return [...months].map(([label, { value, weight, count }]) => ({ label, value: value / weight, count }))
      .filter(({ value }) => Number.isFinite(value))
      .sort((a, b) => a.label.localeCompare(b.label)).slice(-12)
  })()
  const group = useMemo(() => dimension && measure ? analyzeSegments(rows, dimension, measure.column, {
    sortBy: measure.aggregation === 'average' ? 'average' : 'total', limit: 6, minCount: 2, weighting: measure.weighting, unit: measure.unit,
  }) : null, [rows, dimension, measure])
  const timeline = role !== 'Manager' && (measure?.weighting ? weightedTrend.length > 1 : Boolean(trend))
  const points: EvidencePoint[] = timeline && measure?.weighting ? weightedTrend : timeline && trend ? trend.months.slice(-12).map(({ month, total, count }) => ({
    label: month, value: measure?.aggregation === 'average' ? total / count : total, count,
  })) : group?.groups.map((item) => ({ label: item.label, value: measure?.aggregation === 'average' ? item.average : item.total, count: item.count, share: measure?.aggregation === 'sum' ? item.share : null })) ?? []
  const unit = measure?.weighting ? 'fraction' : measure?.unit
  const first = group?.groups[0]
  return <section className="summary-section" aria-labelledby="workspace-performance">
    <div className="section-heading"><h2 id="workspace-performance">{headings[role]}</h2>
      <button type="button" className="text-button" onClick={() => onAsk(measure?.role === 'revenue' ? 'How can I improve my sales?' : 'Analyze this dataset and suggest next steps.')}>Investigate with AI Analyst</button>
    </div>
    {!kpis.length && <p>No suitable numeric measures in the active scope. Check the filters or review field roles in Data Quality.</p>}
    <div className={'metrics-grid product-metrics role-' + role.toLowerCase()}>
      {kpis.map((metric) => <article className="metric-card" key={metric.label} aria-label={metric.label + ' KPI'}>
        <p>{metric.label}</p><strong>{formatSemanticValue(metric.value, metric.unit)}</strong>
        <small>{metric.note} · {metric.aggregation}</small>
        {metric.field && (metric.aggregation === 'sum' || metric.aggregation === 'average') &&
          <label className="kpi-aggregation">Aggregation<select aria-label={'Aggregation for ' + metric.label} value={metric.aggregation}
            onChange={(event) => onAggregationChange(metric.field!, event.target.value)}>
            <option value="sum" disabled={metric.unit !== 'number'}>Sum</option><option value="average">Average</option>
          </select></label>}
      </article>)}
    </div>
    <div className="workspace-overview-grid">
      {points.length > 1 && measure && <section className="panel">
        <Suspense fallback={<p>Loading data visualization...</p>}><EvidenceVisual title={(timeline ? 'Monthly ' : '') + measure.column + (timeline ? '' : ' by ' + dimension)}
          points={points} timeline={timeline} unit={unit} /></Suspense>
      </section>}
      <section className="panel overview-highlights">
        <h3>{role === 'Analyst' ? 'Quality and interpretation' : role === 'Employee' ? 'What to check' : 'Signals and next steps'}</h3>
        {first && measure && <p><strong>{first.label}</strong> leads displayed {dimension} groups at {formatSemanticValue(measure.aggregation === 'average' ? first.average : first.total, unit)} {measure.column} across {first.count.toLocaleString()} valid records.</p>}
        <p>{context.missingCells.toLocaleString()} blank cells and {context.duplicateRows.toLocaleString()} exact repeated rows in this scope.</p>
        <button type="button" className="text-button" onClick={onQuality}>Open data quality</button>
        {first && dimension && <button type="button" className="text-button" onClick={() => onAsk('Compare ' + measure?.column + ' by ' + dimension)}>Investigate {dimension}</button>}
      </section>
    </div>
  </section>
}
