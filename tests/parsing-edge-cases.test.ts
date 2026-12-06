import { describe, expect, it } from 'vitest'
import {
  analyzeRows,
  calculateCorrelations,
  detectDateOrderIssues,
  toFiniteNumber,
} from '../src/lib/analysis-core.mjs'

describe('parsing and statistical edge cases', () => {
  it('parses grouped, currency, percentage, and accounting values', () => {
    expect(toFiniteNumber('1 250.50')).toBe(1250.5)
    expect(toFiniteNumber('₹1,200')).toBe(1200)
    expect(toFiniteNumber('$34.20')).toBe(34.2)
    expect(toFiniteNumber('45%')).toBe(45)
    expect(toFiniteNumber('(450)')).toBe(-450)
  })

  it('flags chronological inconsistencies without rejecting valid rows', () => {
    const result = detectDateOrderIssues([
      { 'Order Date': '2024-01-10', 'Ship Date': '2024-01-12' },
      { 'Order Date': '2024-02-10', 'Ship Date': '2024-02-08' },
    ], 'Order Date', 'Ship Date')

    expect(result.comparedRows).toBe(2)
    expect(result.violationRows).toBe(1)
    expect(result.examples[0]?.rowNumber).toBe(3)
  })

  it('returns stable zero or null shape statistics for degenerate data', () => {
    const constant = analyzeRows([{ Value: 7 }, { Value: 7 }, { Value: 7 }]).numericStats[0]
    expect(constant.standardDeviation).toBe(0)
    expect(constant.skewness).toBe(0)
    expect(constant.kurtosis).toBe(0)

    const short = analyzeRows([{ Value: 7 }, { Value: 8 }]).numericStats[0]
    expect(short.skewness).toBeNull()
    expect(short.kurtosis).toBeNull()

    expect(calculateCorrelations([
      { A: 1, B: 2 },
      { A: 1, B: 3 },
      { A: 1, B: 4 },
    ], ['A', 'B'])).toEqual([])
  })
})
