
import { describe, expect, it } from 'vitest'
import {
  aggregateRows,
  analyzeRows,
  buildBusinessContext,
  buildHistogram,
  calculateCorrelations,
  countDuplicateRows,
  countDuplicateKeys,
  detectDateOrderIssues,
  detectOutliers,
  metricsForRole,
  toFiniteNumber,
  type DatasetRow,
} from './analysis'

describe('dataset analysis', () => {
  const rows: DatasetRow[] = [
    { Region: 'West', Revenue: 100, Profit: 20 },
    { Region: 'West', Revenue: 200, Profit: null },
    { Region: 'East', Revenue: 300, Profit: 50 },
  ]

  it('detects numeric fields and missing cells', () => {
    const result = analyzeRows(rows)

    expect(result.columns).toEqual(['Region', 'Revenue', 'Profit'])
    expect(result.numericStats.map((stat) => stat.column)).toEqual([
      'Revenue',
      'Profit',
    ])
    expect(
      result.numericStats.find((stat) => stat.column === 'Revenue')?.average,
    ).toBe(200)
    expect(
      result.numericStats.find((stat) => stat.column === 'Revenue')?.sum,
    ).toBe(600)
    expect(result.missingCells).toBe(1)
    expect(result.qualityScore).toBe(88.89)
  })

  it('does not convert blank or null values to zero', () => {
    expect(toFiniteNumber('')).toBeNull()
    expect(toFiniteNumber('   ')).toBeNull()
    expect(toFiniteNumber(null)).toBeNull()
    expect(toFiniteNumber('1,250')).toBe(1250)

    const result = analyzeRows([
      { Sales: 100 },
      { Sales: '' },
      { Sales: null },
      { Sales: 200 },
    ])

    expect(result.numericStats[0].count).toBe(2)
    expect(result.numericStats[0].average).toBe(150)
    expect(result.numericStats[0].sum).toBe(300)
  })

  it('does not treat identifier-like numbers as measures', () => {
    const result = analyzeRows([
      { 'Order ID': 1001, 'Postal Code': 90210, Sales: 120 },
      { 'Order ID': 1002, 'Postal Code': 90211, Sales: 180 },
    ])

    expect(result.numericStats.map((stat) => stat.column)).toEqual(['Sales'])
  })

  it('provides meaningful metrics and role-specific detail', () => {
    const analysis = analyzeRows(rows)

    expect(metricsForRole(analysis, 'Executive')).toHaveLength(2)
    expect(metricsForRole(analysis, 'Analyst')).toHaveLength(2)
    expect(metricsForRole(analysis, 'Analyst')[0].trend).toBe('neutral')
    expect(metricsForRole(analysis, 'Analyst')[0].note).toContain('average')
  })

  it('aggregates measures by a selected group', () => {
    const grouped = aggregateRows(rows, 'Region', 'Revenue', 'Region')

    expect(grouped).toEqual([
      { Region: 'West', Revenue: 300 },
      { Region: 'East', Revenue: 300 },
    ])
  })

  it('builds grouped insights for business questions', () => {
    const superstoreLike: DatasetRow[] = [
      {
        Region: 'West',
        Category: 'Furniture',
        Sales: 100,
        Profit: -10,
        'Order Date': '2024-01-05',
      },
      {
        Region: 'East',
        Category: 'Technology',
        Sales: 300,
        Profit: 80,
        'Order Date': '2024-01-15',
      },
      {
        Region: 'West',
        Category: 'Technology',
        Sales: 250,
        Profit: 40,
        'Order Date': '2024-02-02',
      },
    ]

    const context = buildBusinessContext(superstoreLike)

    expect(context.rows).toBe(3)
    expect(
      context.groupedInsights.some(
        (item) => item.dimension === 'Region' && item.measure === 'Sales',
      ),
    ).toBe(true)
    expect(
      context.groupedInsights.some(
        (item) => item.dimension === 'Category' && item.measure === 'Profit',
      ),
    ).toBe(true)
    expect(
      context.monthlyTrends.some(
        (item) =>
          item.dateColumn === 'Order Date' && item.measure === 'Sales',
      ),
    ).toBe(true)
    expect(
      context.notes.some((note) =>
        note.includes('Sales-like measure detected'),
      ),
    ).toBe(true)
  })

  it('uses the union of keys across JSON rows and counts absent fields as missing', () => {
    const result = analyzeRows([
      { Region: 'West', Sales: 100 },
      { Region: 'East', Profit: 25 },
    ])
    expect(result.columns).toEqual(['Region', 'Sales', 'Profit'])
    expect(result.rows).toBe(2)
    expect(result.missingCells).toBe(2)
    expect(result.numericStats.map((stat) => stat.column).sort()).toEqual(['Profit', 'Sales'])
  })

  it('does not classify mostly textual columns as numeric measures', () => {
    const result = analyzeRows([
      { Segment: '001', Sales: 10 },
      { Segment: 'Retail', Sales: 20 },
      { Segment: 'Online', Sales: 30 },
      { Segment: 'Wholesale', Sales: 40 },
    ])
    expect(result.numericStats.map((stat) => stat.column)).toEqual(['Sales'])
  })

  it('rejects an aggregation that uses the same field as label and measure', () => {
    expect(aggregateRows([{ Sales: 10 }, { Sales: 20 }], 'Sales', 'Sales')).toEqual([])
  })

  it('does not corrupt a measure when the selected group column equals the measure', () => {
    const grouped = aggregateRows([
      { Region: 'West', Sales: 10 },
      { Region: 'East', Sales: 20 },
    ], 'Region', 'Sales', 'Sales')
    expect(grouped).toEqual([
      { Region: 'West', Sales: 10 },
      { Region: 'East', Sales: 20 },
    ])
  })

  it('creates real frequency bins for a histogram', () => {
    const histogram = buildHistogram([
      { Sales: 1 }, { Sales: 2 }, { Sales: 3 }, { Sales: 4 }, { Sales: 5 },
    ], 'Sales', 2)
    expect(histogram).toHaveLength(2)
    expect(histogram.reduce((total, bin) => total + bin.value, 0)).toBe(5)
  })




  it('calculates median, quartiles, and population standard deviation', () => {
    const stat = analyzeRows([{ Value: 1 }, { Value: 2 }, { Value: 3 }, { Value: 4 }]).numericStats[0]
    expect(stat.average).toBe(2.5)
    expect(stat.median).toBe(2.5)
    expect(stat.q1).toBe(1.75)
    expect(stat.q3).toBe(3.25)
    expect(stat.standardDeviation).toBeCloseTo(Math.sqrt(1.25))
  })

  it('does not silently turn malformed comma decimals into a different value', () => {
    expect(toFiniteNumber('1,250.50')).toBe(1250.5)
    expect(toFiniteNumber('(1,250.50)')).toBe(-1250.5)
    expect(toFiniteNumber('12.5%')).toBe(12.5)
    expect(toFiniteNumber('1,2')).toBeNull()
    expect(toFiniteNumber('1 250')).toBe(1250)
    expect(toFiniteNumber('12,34,567')).toBe(1234567)
    expect(toFiniteNumber('12 34 567')).toBe(1234567)
    expect(toFiniteNumber('1 2')).toBeNull()
  })

  it('supports explicit field type overrides for ambiguous columns', () => {
    const rows = [
      { Code: '001', Value: '10', DateText: '2024-01-01' },
      { Code: '002', Value: '20', DateText: '2024-01-02' },
      { Code: '003', Value: '30', DateText: '2024-01-03' },
    ]
    expect(analyzeRows(rows).numericStats.map((item) => item.column)).toContain('Value')
    const forced = analyzeRows(rows, { Code: 'numeric', DateText: 'categorical' })
    expect(forced.numericStats.map((item) => item.column)).toContain('Code')
    expect(forced.numericStats.map((item) => item.column)).not.toContain('DateText')
    const context = buildBusinessContext(rows, { Code: 'numeric' })
    expect(context.fieldProfiles.find((field) => field.column === 'Code')?.confidence).toBe('user-set')
  })

  it('counts duplicate business keys and reports missing key components separately', () => {
    const result = countDuplicateKeys([
      { Order: 'A-1', Store: 'North', Amount: 10 },
      { Order: ' a-1 ', Store: 'NORTH', Amount: 20 },
      { Order: '', Store: 'North', Amount: 30 },
      { Store: 'North', Amount: 40 },
    ], ['Order', 'Store'])
    expect(result.duplicateRows).toBe(1)
    expect(result.missingKeyRows).toBe(2)
    expect(result.keyColumns).toEqual(['Order', 'Store'])
  })

  it('counts exact duplicate rows independent of key order but distinguishes absent from explicit null fields', () => {
    expect(countDuplicateRows([
      { Region: 'West', Sales: 100 },
      { Sales: 100, Region: 'West' },
      { Region: 'East', Sales: 100 },
    ])).toBe(1)
    expect(countDuplicateRows([{ A: 1 }, { A: 1, B: null }])).toBe(0)
  })

  it('detects later event dates that occur before earlier event dates', () => {
    const result = detectDateOrderIssues([
      { 'Order Date': '2024-01-02', 'Ship Date': '2024-01-04' },
      { 'Order Date': '2024-02-05', 'Ship Date': '2024-02-01' },
      { 'Order Date': '2024-03-01', 'Ship Date': null },
    ], 'Order Date', 'Ship Date')
    expect(result.comparedRows).toBe(2)
    expect(result.violationRows).toBe(1)
    expect(result.examples[0].rowNumber).toBe(3)
  })

  it('flags potential IQR outliers without calling them errors', () => {
    const result = detectOutliers([
      { Sales: 10 }, { Sales: 11 }, { Sales: 12 }, { Sales: 13 }, { Sales: 14 }, { Sales: 1000 },
    ], 'Sales')
    expect(result.count).toBe(1)
    expect(result.values).toEqual([1000])
    expect(detectOutliers([{ Sales: 1 }, { Sales: 2 }, { Sales: 3 }], 'Sales').count).toBe(0)
  })

  it('calculates Pearson correlations using only paired valid values', () => {
    const result = calculateCorrelations([
      { Sales: 10, Profit: 1 },
      { Sales: 20, Profit: 2 },
      { Sales: 30, Profit: 3 },
      { Sales: 40, Profit: null },
    ], ['Sales', 'Profit'])
    expect(result).toHaveLength(1)
    expect(result[0].correlation).toBe(1)
    expect(result[0].pairedRows).toBe(3)
    expect(result[0].strength).toBe('strong')
  })

  it('includes audit signals in the business context', () => {
    const context = buildBusinessContext([
      { Region: 'West', Sales: 10, Profit: 1 },
      { Region: 'West', Sales: 10, Profit: 1 },
      { Region: 'East', Sales: 20, Profit: 2 },
      { Region: 'North', Sales: 30, Profit: 3 },
      { Region: 'South', Sales: 1000, Profit: 4 },
    ])
    expect(context.duplicateRows).toBe(1)
    expect(context.outlierSummary.some((item) => item.column === 'Sales')).toBe(true)
    expect(context.correlations.some((item) => item.x === 'Sales' && item.y === 'Profit')).toBe(true)
  })

  it('reports non-numeric values excluded from numeric measures', () => {
    const result = analyzeRows([
      { Sales: '100' },
      { Sales: 'unknown' },
      { Sales: '200' },
      { Sales: '300' },
    ])
    expect(result.numericStats[0].count).toBe(3)
    expect(result.numericStats[0].invalid).toBe(1)
    expect(buildBusinessContext([{ Sales: '100' }, { Sales: 'unknown' }, { Sales: '200' }, { Sales: '300' }]).notes.some((note) => note.includes('non-numeric non-empty values'))).toBe(true)
  })

})
