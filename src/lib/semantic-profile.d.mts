import type { BusinessContext, DatasetRow } from './analysis-core.mjs'
export const semanticRoles: readonly string[]
export type SemanticField = { column: string; role: string; confidence: string; unique: number; numeric: boolean; unit: string; aggregation: 'sum' | 'average' | 'distinct' | null; preferredDimension: boolean; weighting: { numerator: string; denominator: string } | null }
export type Kpi = { field: string | null; label: string; value: number | null; count: number; unit: string; aggregation: string; note: string }
export function profileSemantics(context: BusinessContext, rows: DatasetRow[], overrides?: Record<string, string>): SemanticField[]
export function semanticMeasures(fields: SemanticField[]): SemanticField[]
export function semanticDimensions(fields: SemanticField[]): string[]
export function formatSemanticValue(value: number | null, unit?: string): string
export function buildKpis(rows: DatasetRow[], fields: SemanticField[], role: string, choices?: Record<string, string>): Kpi[]

export function pairedMargin(rows: DatasetRow[], revenue: string, profit: string): { count: number; value: number | null; unit: string; sales: number; profit: number }
