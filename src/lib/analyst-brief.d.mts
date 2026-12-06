import type { BusinessContext, DatasetRow } from './analysis-core.mjs'
export function createAnalystBrief(options: { fileName?: string; generatedAt?: string; context: BusinessContext; rows?: DatasetRow[] }): string
