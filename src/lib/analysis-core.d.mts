export type DatasetRow = Record<string, unknown>
export type NumericStat = { column: string; average: number; median: number; q1: number; q3: number; standardDeviation: number; variance: number; mode: number | null; count: number; minimum: number; maximum: number; sum: number; missing: number; invalid: number; skewness: number | null; kurtosis: number | null }
export type DatasetAnalysis = { rows: number; columns: string[]; numericStats: NumericStat[]; missingCells: number; qualityScore: number }
export type Metric = { label: string; value: string; change: string; trend: 'up' | 'down' | 'neutral'; note: string }
export type BusinessContext = {
  rows: number; columns: number; columnNames: string[]; missingCells: number; qualityScore: number; numericStats: NumericStat[]
  dateOrderIssues: { earlierColumn: string; laterColumn: string; comparedRows: number; violationRows: number; examples: { rowNumber: number; earlier: string; later: string }[] }[]
  duplicateRows: number
  outlierSummary: { column: string; count: number; lowerFence: number | null; upperFence: number | null; values: number[] }[]
  correlations: { x: string; y: string; correlation: number; pairedRows: number; strength: 'strong' | 'moderate' | 'weak' }[]
  fieldProfiles: { column: string; type: 'numeric' | 'date' | 'categorical'; uniqueValues: number; missing: number; missingRate: number; nonEmpty: number; numericUnparsed: number; numericParseRate: number; dateParseRate: number; confidence: 'user-set' | 'high' | 'medium' | 'low' | 'heuristic'; classificationReason: string; overridden: boolean; constant: boolean; nearConstant: boolean; highCardinality: boolean }[]
  groupedInsights: { dimension: string; measure: string; groups: { label: string; total: number; average: number; count: number }[] }[]
  monthlyTrends: { dateColumn: string; measure: string; months: { month: string; total: number; count: number }[] }[]
  notes: string[]
}
export function parseDate(value: unknown): Date | null
export function toFiniteNumber(value: unknown): number | null
export function formatMetricValue(value: number): string
export function isLikelyIdentifier(column: string): boolean
export function isDateColumn(column: string, rows: DatasetRow[]): boolean
export function analyzeRows(rows: DatasetRow[], typeOverrides?: Record<string, 'numeric' | 'date' | 'categorical'>): DatasetAnalysis
export function metricsForRole(analysis: DatasetAnalysis, role: 'Executive' | 'Manager' | 'Analyst' | 'Employee'): Metric[]
export function rolePrompt(role: 'Executive' | 'Manager' | 'Analyst' | 'Employee'): string
export function aggregateRows(rows: DatasetRow[], labelColumn: string, valueColumn: string, groupColumn?: string, aggregation?: 'sum' | 'average', weighting?: { numerator: string; denominator: string } | null): DatasetRow[]
export function buildHistogram(rows: DatasetRow[], column: string, binCount?: number): { label: string; value: number }[]
export function calculateMissingPatterns(rows: DatasetRow[]): { pattern: string; count: number; percentage: number }[]
export function calculateCategoricalSummary(rows: DatasetRow[], column: string, limit?: number): { label: string; count: number }[]
export function countDuplicateRows(rows: DatasetRow[]): number
export function countDuplicateKeys(rows: DatasetRow[], keyColumns: string[]): { keyColumns: string[]; duplicateRows: number; missingKeyRows: number; examples: DatasetRow[] }
export function detectDateOrderIssues(rows: DatasetRow[], earlierColumn: string, laterColumn: string): { earlierColumn: string; laterColumn: string; comparedRows: number; violationRows: number; examples: { rowNumber: number; earlier: string; later: string }[] }
export function detectOutliers(rows: DatasetRow[], column: string): { column: string; count: number; lowerFence: number | null; upperFence: number | null; values: number[] }
export function calculateCorrelations(rows: DatasetRow[], columns: string[]): { x: string; y: string; correlation: number; pairedRows: number; strength: 'strong' | 'moderate' | 'weak' }[]
export function buildBusinessContext(rows: DatasetRow[], typeOverrides?: Record<string, 'numeric' | 'date' | 'categorical'>): BusinessContext
