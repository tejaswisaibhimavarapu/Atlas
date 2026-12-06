import { toFiniteNumber } from './analysis-core.mjs'

export function summarizeScenario(rows = [], column = '') {
  let count = 0
  let total = 0
  for (const row of rows) {
    const value = toFiniteNumber(row[column])
    if (value === null) continue
    count += 1
    total += value
  }
  return { count, total, mean: count ? total / count : 0 }
}

export function scenarioProjection({ baseline = 0, upliftPercent = 0, cost = 0 } = {}) {
  const uplift = baseline * upliftPercent / 100
  return { baseline, uplift, projected: baseline + uplift, cost, netImpact: uplift - cost, roi: cost > 0 ? (uplift - cost) / cost * 100 : null }
}

export function sensitivityScenarios(baseline, cost = 0) {
  return [-10, -5, 0, 5, 10, 15, 20].map((upliftPercent) => ({
    ...scenarioProjection({ baseline, upliftPercent, cost }), upliftPercent,
  }))
}

/** Rates share a revenue basis; fixed costs and investment use the same reporting period. */
export function compareStrategies(baselineRevenue, baselineCostRate, baselineFixedCost, strategies) {
  const rate = (value) => Number.isFinite(value) && value >= 0 && value <= 100
  const money = (value) => Number.isFinite(value) && value >= 0
  if (!money(baselineRevenue) || baselineRevenue === 0 || !rate(baselineCostRate) || !money(baselineFixedCost)) return null
  const baselineProfit = baselineRevenue * (1 - baselineCostRate / 100) - baselineFixedCost
  const results = []
  for (const strategy of strategies) {
    const { name, growth, growthRange, costRate, costRange, fixedCost, investment } = strategy
    if (!Number.isFinite(growth) || growth < -100 || !rate(growthRange) || !rate(costRate) || !rate(costRange) || !money(fixedCost) || !money(investment)) return null
    const project = (caseName, revenueGrowth, variableCostRate) => {
      const revenue = baselineRevenue * (1 + revenueGrowth / 100)
      const contributionRate = 1 - variableCostRate / 100
      const variableCost = revenue * variableCostRate / 100
      const totalCost = variableCost + fixedCost + investment
      const profit = revenue - totalCost
      return {
        name, caseName, revenueGrowth, variableCostRate, fixedCost, investment, revenue, variableCost, totalCost, profit,
        margin: revenue > 0 ? profit / revenue * 100 : null,
        profitChange: profit - baselineProfit,
        investmentRoi: investment > 0 ? (profit - baselineProfit) / investment * 100 : null,
        breakEvenRevenue: contributionRate > 0 ? (fixedCost + investment) / contributionRate : null,
      }
    }
    const growthLevels = [Math.max(-100, growth - growthRange), growth, growth + growthRange]
    const costLevels = [Math.min(100, costRate + costRange), costRate, Math.max(0, costRate - costRange)]
    const cases = ['Worst', 'Base', 'Best'].map((label, i) => project(label, growthLevels[i], costLevels[i]))
    const sensitivity = growthLevels.map((growthValue) => costLevels.map((costValue) => project('Sensitivity', growthValue, costValue)))
    const finite = [...cases, ...sensitivity.flat()].every((item) => Object.values(item).every((value) => typeof value !== 'number' || Number.isFinite(value)))
    if (!finite) return null
    results.push({ name, cases, sensitivity, growthLevels, costLevels })
  }
  return { baselineProfit, strategies: results }
}
