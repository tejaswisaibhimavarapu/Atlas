export type {
  DatasetRow,
  NumericStat,
  DatasetAnalysis,
  Metric,
  BusinessContext,
} from './analysis-core.mjs'

export {
  toFiniteNumber,
  formatMetricValue,
  isLikelyIdentifier,
  isDateColumn,
  analyzeRows,
  metricsForRole,
  rolePrompt,
  aggregateRows,
  buildHistogram,
  calculateMissingPatterns,
  calculateCategoricalSummary,
  countDuplicateRows,
  countDuplicateKeys,
  detectDateOrderIssues,
  detectOutliers,
  calculateCorrelations,
  buildBusinessContext,
} from './analysis-core.mjs'
