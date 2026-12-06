import type { DatasetRow } from './analysis-core.mjs'
export type AnalyticsScope = {
  mode: 'filtered' | 'complete'
  search?: string
  category?: { column: string; value: string }
  number?: { column: string; min: number | null; max: number | null }
  date?: { column: string | null; from: string; to: string }
}
export function validateScope(input: unknown, columns: Set<string>): AnalyticsScope
export function applyScope(rows: DatasetRow[], scope: AnalyticsScope, dateColumns?: string[]): DatasetRow[]
