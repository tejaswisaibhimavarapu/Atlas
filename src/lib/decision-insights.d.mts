export type DecisionInsight = { type: 'review'|'opportunity'|'signal'|'neutral'; title: string; detail: string; evidence: string; action: string }
export function generateDecisionInsights(rows?: unknown[], context?: Record<string, unknown>): DecisionInsight[]
