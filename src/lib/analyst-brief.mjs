const safe = (value) => String(value ?? '').replace(/[|]/g, '\\|')
const fmt = (value) => Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US', { maximumFractionDigits: 3 }) : String(value ?? '—')

/** Create a transparent, deterministic Markdown brief from Atlas's computed context. */
export function createAnalystBrief({ fileName = 'dataset', generatedAt = new Date().toISOString(), context, rows = [] }) {
  if (!context || !Array.isArray(context.numericStats) || !Array.isArray(context.fieldProfiles)) throw new TypeError('A valid computed analysis context is required.')
  const stats = context.numericStats.slice(0, 12)
  const recommendations = []
  if (context.missingCells > 0) recommendations.push(`Investigate ${fmt(context.missingCells)} missing cells before using affected fields for decision-making.`)
  if (context.duplicateRows > 0) recommendations.push(`Review ${fmt(context.duplicateRows)} exact duplicate rows; confirm whether they represent duplicate records or valid repeat events.`)
  if (context.outlierSummary?.length) recommendations.push(`Review potential outliers in ${context.outlierSummary.map((item) => item.column).join(', ')}. IQR flags are not automatically errors.`)
  const lowConfidence = context.fieldProfiles.filter((field) => field.confidence === 'low')
  if (lowConfidence.length) recommendations.push(`Validate inferred field types for ${lowConfidence.map((field) => field.column).join(', ')}.`)
  if (context.correlations?.length) {
    const strongest = [...context.correlations].sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation))[0]
    if (strongest) recommendations.push(`Explore the association between ${strongest.x} and ${strongest.y} (Pearson r=${fmt(strongest.correlation)}; ${fmt(strongest.pairedRows)} paired records). Association is not causation.`)
  }
  if (!recommendations.length) recommendations.push('No major automatic review flags were detected by the checks summarized here. This is not a guarantee of data quality.')
  const monthly = (context.monthlyTrends ?? []).slice(0, 3)
  const grouped = (context.groupedInsights ?? []).slice(0, 5)
  const lines = [
    '# Atlas Analyst Brief', '', `**Dataset:** ${safe(fileName)}`, `**Generated:** ${generatedAt}`, `**Rows:** ${fmt(context.rows ?? rows.length)} · **Columns:** ${fmt(context.columns ?? context.columnNames?.length ?? 0)}`, '',
    '## Data quality overview', '', `- Completeness score: ${fmt(context.qualityScore)}% (blank-cell measure only)`, `- Missing cells: ${fmt(context.missingCells)}`, `- Exact duplicate rows: ${fmt(context.duplicateRows ?? 0)}`, `- Potential outlier fields: ${fmt(context.outlierSummary?.length ?? 0)}`, `- Fields with ambiguous typing: ${fmt(lowConfidence.length)}`, '',
    '## Numeric summary', '', '| Field | Valid values | Sum | Average | Median | Min | Max |', '|---|---:|---:|---:|---:|---:|---:|',
    ...stats.map((s) => `| ${safe(s.column)} | ${fmt(s.count)} | ${fmt(s.sum)} | ${fmt(s.average)} | ${fmt(s.median)} | ${fmt(s.minimum)} | ${fmt(s.maximum)} |`), '',
    '## Group comparisons', '', ...(grouped.length ? grouped.map((g) => `- **${safe(g.measure)} by ${safe(g.dimension)}:** ${g.groups.slice(0, 5).map((x) => `${safe(x.label)} (${fmt(x.total ?? x.value)})`).join('; ')}`) : ['- No grouped comparison was available.']), '',
    '## Period trends', '', ...(monthly.length ? monthly.map((trend) => `- **${safe(trend.measure)} over ${safe(trend.dateColumn)}:** ${trend.months.slice(-6).map((m) => `${m.month}: ${fmt(m.total)}`).join('; ')}`) : ['- No multi-period trend was detected.']), '',
    '## Recommended analyst follow-up', '', ...recommendations.map((r, i) => `${i + 1}. ${r}`), '',
    '## Method and limitations', '', '- Statistics are descriptive and calculated from the uploaded dataset; missing/invalid values may be excluded from individual calculations.', '- Completeness is based on blank cells and is not a comprehensive quality score.', '- Outliers are review flags, not proof of error.', '- Correlation does not establish causation.', '- Grouped summaries and trends depend on automatic field detection; verify column interpretation and filters.', '',
  ]
  return lines.join('\n')
}
