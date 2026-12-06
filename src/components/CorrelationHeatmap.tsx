import { Fragment } from 'react'
import type { BusinessContext } from '../lib/analysis'

interface CorrelationHeatmapProps {
  displayContext: BusinessContext
}

export function CorrelationHeatmap({ displayContext }: CorrelationHeatmapProps) {
  return (
    <section className="panel correlation-panel" aria-labelledby="correlation-heading">
      <div className="panel-heading">
        <div><p className="eyebrow">RELATIONSHIP MAP</p><h2 id="correlation-heading">Correlation heatmap</h2></div>
        <span className="quality-help">Association only; not causation</span>
      </div>
      {displayContext.numericStats.length > 1
        ? <div className="correlation-grid" style={{ gridTemplateColumns: `repeat(${Math.min(8, displayContext.numericStats.length) + 1}, minmax(70px, 1fr))` }}>
            <div className="correlation-cell correlation-label" />
            {displayContext.numericStats.slice(0, 8).map((stat) => <div className="correlation-cell correlation-label" key={`header-${stat.column}`}>{stat.column}</div>)}
            {displayContext.numericStats.slice(0, 8).map((rowStat) => (
              <Fragment key={rowStat.column}>
                <div className="correlation-cell correlation-label">{rowStat.column}</div>
                {displayContext.numericStats.slice(0, 8).map((columnStat) => {
                  const value = rowStat.column === columnStat.column ? (rowStat.count >= 3 && rowStat.variance > 0 ? 1 : undefined) : displayContext.correlations.find((item) => (item.x === rowStat.column && item.y === columnStat.column) || (item.y === rowStat.column && item.x === columnStat.column))?.correlation
                  return <div className="correlation-cell" key={`${rowStat.column}-${columnStat.column}`} title={value === undefined ? 'Insufficient paired variation' : `Pearson r = ${value.toFixed(2)}`} style={{ background: value === undefined ? 'var(--surface)' : `rgba(20, 122, 91, ${Math.min(0.75, Math.max(0.08, Math.abs(value) * 0.75))})`, color: value !== undefined && Math.abs(value) > 0.55 ? '#fff' : 'var(--ink)' }}>{value === undefined ? '—' : value.toFixed(2)}</div>
                })}
              </Fragment>
            ))}
          </div>
        : <p>At least two varying numeric fields are needed to build a correlation heatmap.</p>}
    </section>
  )
}
