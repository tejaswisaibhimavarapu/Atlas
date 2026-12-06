export function summarizeScenario(rows: Record<string, unknown>[], column: string): { count: number; total: number; mean: number }

type Strategy = {
  name: string
  growth: number
  growthRange: number
  costRate: number
  costRange: number
  fixedCost: number
  investment: number
}
type Projection = {
  name: string
  caseName: string
  revenueGrowth: number
  variableCostRate: number
  fixedCost: number
  investment: number
  revenue: number
  variableCost: number
  totalCost: number
  profit: number
  margin: number | null
  profitChange: number
  investmentRoi: number | null
  breakEvenRevenue: number | null
}
export function compareStrategies(
  baselineRevenue: number, baselineCostRate: number, baselineFixedCost: number, strategies: Strategy[],
): null | {
  baselineProfit: number
  strategies: { name: string; cases: Projection[]; sensitivity: Projection[][]; growthLevels: number[]; costLevels: number[] }[]
}
