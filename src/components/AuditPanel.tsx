import { formatMetricValue } from '../lib/analysis'
import type { BusinessContext } from '../lib/analysis'

interface AuditPanelProps {
  displayContext: BusinessContext
  insightContext: BusinessContext
  missingPatterns: { pattern: string; percentage: number }[]
  categoricalProfile: { column: string; type: string; uniqueValues: number } | undefined
  categoricalSummary: { label: string; count: number }[]
  typeOverrides: Record<string, 'numeric' | 'date' | 'categorical'>
  businessKeyInput: string
  businessKeyColumns: string[]
  invalidBusinessKeyNames: string[]
  businessKeyCheck: { duplicateRows: number; missingKeyRows: number; keyColumns: string[] }
  onTypeOverrideChange: (column: string, type: string) => void
  onBusinessKeyInputChange: (value: string) => void
}

export function AuditPanel({
  displayContext, insightContext,
  missingPatterns, categoricalProfile, categoricalSummary,
  typeOverrides, businessKeyInput, businessKeyColumns, invalidBusinessKeyNames, businessKeyCheck,
  onTypeOverrideChange, onBusinessKeyInputChange,
}: AuditPanelProps) {
  return (
    <section className="data-audit panel" aria-labelledby="audit-heading">
      <div className="panel-heading">
        <div><p className="eyebrow">DATA QUALITY &amp; RELATIONSHIPS</p><h2 id="audit-heading">Checks beyond completeness</h2></div>
        <span className="quality-help">Review signals, not automatic proof of errors</span>
      </div>
      <div className="audit-stats">
        <div><strong>{displayContext.duplicateRows.toLocaleString()}</strong><span>Exact duplicate rows</span></div>
        <div><strong>{displayContext.outlierSummary.reduce((sum, item) => sum + item.count, 0).toLocaleString()}</strong><span>Potential outlier values</span></div>
        <div><strong>{displayContext.correlations.length.toLocaleString()}</strong><span>Correlations reported</span></div>
        <div><strong>{displayContext.fieldProfiles.filter((field) => field.missing > 0).length.toLocaleString()}</strong><span>Fields with blank values</span></div>
      </div>
      <div className="audit-details">
        <div>
          <h3>Fields with missing values</h3>
          {displayContext.fieldProfiles.some((field) => field.missing > 0)
            ? <ul>{displayContext.fieldProfiles.filter((field) => field.missing > 0).sort((a, b) => b.missing - a.missing).slice(0, 5).map((field) => <li key={field.column}><strong>{field.column}</strong><span>{field.missing.toLocaleString()} missing · {(field.missingRate * 100).toFixed(1)}% of rows</span></li>)}</ul>
            : <p>No blank or null values were found in the loaded fields.</p>}
          {missingPatterns.length > 1 && <small className="quality-help">Most common missingness pattern: {missingPatterns[0].pattern} ({(missingPatterns[0].percentage * 100).toFixed(1)}% of rows)</small>}
        </div>
        <div>
          <h3>Date consistency checks</h3>
          {displayContext.dateOrderIssues.length
            ? <ul>{displayContext.dateOrderIssues.map((item) => <li key={`${item.earlierColumn}-${item.laterColumn}`}><strong>{item.earlierColumn} → {item.laterColumn}</strong><span>{item.violationRows.toLocaleString()} of {item.comparedRows.toLocaleString()} comparable rows have the later event date earlier than the first date. This is a review flag, not proof of an error.</span></li>)}</ul>
            : <p>No common before/after date pairs were detected automatically. Review date columns manually when order matters.</p>}
        </div>
        <div>
          <h3>Potential outliers</h3>
          {displayContext.outlierSummary.length
            ? <ul>{displayContext.outlierSummary.slice(0, 5).map((item) => <li key={item.column}><strong>{item.column}</strong><span>{item.count} value(s) outside the 1.5×IQR fences</span></li>)}</ul>
            : <p>No IQR outliers detected in eligible fields, or too few values to test.</p>}
        </div>
        <div>
          <h3>Strongest numeric relationships</h3>
          {displayContext.correlations.length
            ? <ul>{displayContext.correlations.slice(0, 5).map((item) => <li key={`${item.x}-${item.y}`}><strong>{item.x} ↔ {item.y}</strong><span>r = {item.correlation.toFixed(2)} · {item.strength} · {item.pairedRows} paired rows</span></li>)}</ul>
            : <p>Two varying numeric fields with at least three paired values are needed.</p>}
          {categoricalSummary.length > 0 && <small className="quality-help">Top values in {categoricalProfile?.column}: {categoricalSummary.slice(0, 3).map((item) => `${item.label} (${item.count})`).join(', ')}</small>}
        </div>
        <div>
          <h3>Field type review</h3>
          <p>Override automatic field typing when a column is misclassified. Changes apply to this active dataset view.</p>
          <div className="field-type-controls">
            {insightContext.fieldProfiles.map((field) => (
              <label key={field.column}>
                <span>{field.column} <small>{field.confidence === 'low' ? '· ambiguous' : field.confidence === 'user-set' ? '· manual' : field.constant ? '· constant' : field.nearConstant ? '· near-constant' : field.highCardinality ? '· high-cardinality' : ''}</small></span>
                <select aria-label={`Type for ${field.column}`} value={typeOverrides[field.column] ?? 'auto'} onChange={(event) => onTypeOverrideChange(field.column, event.target.value)}>
                  <option value="auto">Auto: {field.type}</option>
                  <option value="numeric">Numeric</option>
                  <option value="date">Date</option>
                  <option value="categorical">Categorical</option>
                </select>
                <small>{field.nonEmpty ? `${Math.round(field.numericParseRate * 100)}% numeric parse rate · ${field.numericUnparsed} values not parsed as numeric` : 'No non-empty values'}</small>
              </label>
            ))}
          </div>
        </div>
        <div>
          <h3>Business-key duplicate check</h3>
          <p>Enter one or more exact column names separated by commas (e.g. Order ID, Store ID). Rows missing a key are reported separately.</p>
          <input className="business-key-input" value={businessKeyInput} onChange={(event) => onBusinessKeyInputChange(event.target.value)} placeholder="Order ID, Customer ID" aria-label="Business key columns" />
          {invalidBusinessKeyNames.length > 0 && <p className="field-warning">No matching field for: {invalidBusinessKeyNames.join(', ')}. Use exact column names.</p>}
          {businessKeyColumns.length > 0 ? <>
            <ul>
              <li><strong>{businessKeyCheck.duplicateRows.toLocaleString()}</strong><span>Repeated key combinations</span></li>
              <li><strong>{businessKeyCheck.missingKeyRows.toLocaleString()}</strong><span>Rows with missing key values</span></li>
            </ul>
            <p>Using: {businessKeyColumns.join(', ')}</p>
          </> : <p>Enter exact field names to run this check.</p>}
        </div>
      </div>
      <div className="distribution-panel">
        <div className="distribution-heading">
          <div><h3>Numeric distribution profile</h3><p>Population standard deviation and interpolated quartiles; invalid and blank values are excluded from numeric statistics.</p></div>
          <span>{displayContext.numericStats.length} measures</span>
        </div>
        {displayContext.numericStats.length
          ? <div className="distribution-table-wrap"><table className="distribution-table"><thead><tr><th>Measure</th><th>Valid n</th><th>Mean</th><th>Median</th><th>Mode</th><th>Variance</th><th>Std. dev.</th><th>Skew</th><th>Kurtosis</th><th>Q1</th><th>Q3</th><th>Min</th><th>Max</th></tr></thead><tbody>{displayContext.numericStats.slice(0, 20).map((stat) => <tr key={stat.column}><th scope="row">{stat.column}</th><td>{stat.count.toLocaleString()}</td><td>{formatMetricValue(stat.average)}</td><td>{formatMetricValue(stat.median)}</td><td>{formatMetricValue(stat.mode ?? Number.NaN)}</td><td>{formatMetricValue(stat.variance)}</td><td>{formatMetricValue(stat.standardDeviation)}</td><td>{stat.skewness?.toFixed(2) ?? '—'}</td><td>{stat.kurtosis?.toFixed(2) ?? '—'}</td><td>{formatMetricValue(stat.q1)}</td><td>{formatMetricValue(stat.q3)}</td><td>{formatMetricValue(stat.minimum)}</td><td>{formatMetricValue(stat.maximum)}</td></tr>)}</tbody></table></div>
          : <p>No numeric measures are available. Review field types or upload data with numeric values.</p>}
      </div>
      <p className="audit-footnote">Completeness measures blank cells only. Correlation does not imply causation. Outliers can be valid business events. Business-key results depend on the selected fields and exclude rows with missing key components. Distribution statistics are descriptive and do not establish causation.</p>
    </section>
  )
}
