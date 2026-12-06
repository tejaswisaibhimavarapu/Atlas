import { formatSemanticValue } from '../lib/semantic-profile.mjs'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'

type ChartPoint = { label: string; value: number; group?: string; x?: number; y?: number }

type ChartBuilderProps = {
  fileName: string
  columns: string[]
  numericColumns: string[]
  chartType: string
  xAxis: string
  yAxis: string
  groupBy: string
  points: ChartPoint[]
  aggregation: string
  unit: string
  weighted: boolean
  onAggregationChange: (value: string) => void
  onChartTypeChange: (value: string) => void
  onXAxisChange: (value: string) => void
  onYAxisChange: (value: string) => void
  onGroupChange: (value: string) => void
  onBack: () => void
}

const axisStyle = { fontSize: 10, fill: '#76807f' }
const tooltipStyle = { border: '1px solid #e3e9e6', borderRadius: 6, fontSize: 11 }

function Visualization({ type, points, unit }: { type: string; points: ChartPoint[]; unit: string }) {
  if (!points.length) return <div className="chart-empty">{type === 'scatter' ? 'A scatter plot needs two different numeric fields with valid values.' : 'No numeric values are available for this selection.'}</div>
  const output = (value: number) => formatSemanticValue(value, type === 'histogram' ? 'number' : unit)
  const common = { data: points, margin: { top: 20, right: 18, bottom: 24, left: 0 } }
  if (type === 'scatter') return <ResponsiveContainer width="100%" height={330}><ScatterChart margin={common.margin}><CartesianGrid stroke="#e3e9e6" strokeDasharray="3 3" /><XAxis type="number" dataKey="x" name="X" tick={axisStyle} /><YAxis type="number" dataKey="y" name="Y" tick={axisStyle} /><Tooltip contentStyle={tooltipStyle} cursor={{ strokeDasharray: '3 3' }} /><Scatter data={points.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))} dataKey="y" fill="#147a5b" /></ScatterChart></ResponsiveContainer>
  if (type === 'line') return <ResponsiveContainer width="100%" height={330}><LineChart {...common}><CartesianGrid stroke="#e3e9e6" strokeDasharray="3 3" /><XAxis dataKey="label" tick={axisStyle} /><YAxis tick={axisStyle} tickFormatter={output} /><Tooltip contentStyle={tooltipStyle} formatter={(value) => output(Number(value))} /><Line type="monotone" dataKey="value" stroke="#147a5b" strokeWidth={3} dot={{ r: 3 }} /></LineChart></ResponsiveContainer>
  if (type === 'area') return <ResponsiveContainer width="100%" height={330}><AreaChart {...common}><CartesianGrid stroke="#e3e9e6" strokeDasharray="3 3" /><XAxis dataKey="label" tick={axisStyle} /><YAxis tick={axisStyle} tickFormatter={output} /><Tooltip contentStyle={tooltipStyle} formatter={(value) => output(Number(value))} /><Area type="monotone" dataKey="value" stroke="#147a5b" fill="#d5f4e8" strokeWidth={2} /></AreaChart></ResponsiveContainer>
  return <ResponsiveContainer width="100%" height={330}><BarChart {...common}><CartesianGrid stroke="#e3e9e6" strokeDasharray="3 3" /><XAxis dataKey="label" tick={axisStyle} /><YAxis tick={axisStyle} tickFormatter={output} /><Tooltip contentStyle={tooltipStyle} formatter={(value) => output(Number(value))} /><Bar dataKey="value" fill={type === 'histogram' ? '#a8cfe3' : '#147a5b'} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
}

function typeHeading(chartType: string, xAxis: string, yAxis: string, groupBy: string) {
  if (chartType === 'histogram') return `Distribution of ${yAxis}`
  if (chartType === 'scatter') return `${yAxis} versus ${xAxis}`
  return `${yAxis} by ${xAxis}${groupBy ? ` grouped by ${groupBy}` : ''}`
}

export function ChartBuilder({ fileName, columns, numericColumns, chartType, xAxis, yAxis, groupBy, points, aggregation, unit, weighted, onAggregationChange, onChartTypeChange, onXAxisChange, onYAxisChange, onGroupChange, onBack }: ChartBuilderProps) {
  return <div className="chart-workspace"><div className="view-heading"><div><p className="eyebrow">VISUAL EXPLORATION</p><h1>Build a chart</h1><p>Shape a view from the fields in <strong>{fileName}</strong>.</p></div><button className="upload-button" onClick={onBack}>Back to overview <span>→</span></button></div><div className="chart-builder"><div className="chart-controls"><label>Chart type<select value={chartType} onChange={(event) => onChartTypeChange(event.target.value)}><option value="bar">Bar</option><option value="line">Line</option><option value="area">Area</option><option value="scatter">Scatter</option><option value="histogram">Histogram</option><option value="table">Table</option></select></label><label>Label / X-axis<select value={xAxis} onChange={(event) => onXAxisChange(event.target.value)}>{columns.map((column) => <option key={column}>{column}</option>)}</select></label><label>Value / Y-axis<select value={yAxis} onChange={(event) => onYAxisChange(event.target.value)}>{numericColumns.map((column) => <option key={column}>{column}</option>)}</select></label>{chartType !== 'histogram' && chartType !== 'scatter' && <><label>Aggregation<select value={aggregation} onChange={(event) => onAggregationChange(event.target.value)}><option value="sum" disabled={unit !== "number"}>Sum</option><option value="average">Average</option>{weighted && <option value="weighted">Ratio of sums</option>}</select></label><label>Group by (optional)<select value={groupBy} onChange={(event) => onGroupChange(event.target.value)}><option value="">No grouping</option>{columns.filter((column) => column !== yAxis).map((column) => <option key={column}>{column}</option>)}</select></label></>}</div><div className="chart-preview"><div className="panel-heading"><div><p className="eyebrow">{chartType.toUpperCase()} PREVIEW</p><h2>{typeHeading(chartType, xAxis, yAxis, groupBy)}</h2></div><span className="ready-state"><span />{points.length} points</span></div>{chartType === 'table' ? <div className="preview-table">{points.map((point) => <div className="preview-row" key={`${point.label}-${point.group ?? ''}`}><strong>{point.label}</strong><span>{formatSemanticValue(point.value, unit)}</span><small>{point.group ?? ''}</small></div>)}</div> : <Visualization type={chartType} points={points} unit={unit} />}</div></div></div>
}
