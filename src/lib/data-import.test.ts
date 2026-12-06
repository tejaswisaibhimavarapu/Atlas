import { describe, expect, it } from 'vitest'
import Papa from 'papaparse'
import readXlsxFile from 'read-excel-file/node'
import { makeUniqueHeaders, normalizeJsonRows, rowsToCsv } from './data-import'

describe('JSON dataset import', () => {
  it('accepts an array of records', () => {
    expect(normalizeJsonRows([{ Sales: 10 }, { Sales: 20 }])).toEqual([{ Sales: 10 }, { Sales: 20 }])
  })

  it('unwraps common API response envelopes', () => {
    expect(normalizeJsonRows({ data: [{ Sales: 10 }], page: 1 })).toEqual([{ Sales: 10 }])
    expect(normalizeJsonRows({ results: [{ Region: 'West' }] })).toEqual([{ Region: 'West' }])
    expect(normalizeJsonRows({ rows: [{ Profit: 5 }] })).toEqual([{ Profit: 5 }])
  })

  it('accepts a single record but rejects primitives and arrays of primitives', () => {
    expect(normalizeJsonRows({ Region: 'West', Sales: 10 })).toEqual([{ Region: 'West', Sales: 10 }])
    expect(normalizeJsonRows('not a dataset')).toEqual([])
    expect(normalizeJsonRows([1, null, 'x'])).toEqual([])
    expect(normalizeJsonRows({ data: [1, null, 'x'] })).toEqual([])
  })

  it('does not turn malformed JSON into a successful dataset', () => {
    expect(() => JSON.parse('{"rows": [}')).toThrow()
    expect(normalizeJsonRows({ rows: [] })).toEqual([])
  })
})


describe('spreadsheet header normalization', () => {
  it('makes blank and colliding headers unique without overwriting columns', () => {
    expect(makeUniqueHeaders(['A', 'A', 'A_2', '', null, 'Column 5'])).toEqual([
      'A', 'A_2', 'A_2_2', 'Column 4', 'Column 5', 'Column 5_2',
    ])
    const longHeader = 'x'.repeat(10_000)
    expect(makeUniqueHeaders(['', longHeader, longHeader])).toEqual(['Column 1', longHeader, `${longHeader}_2`])
  })

  it('handles empty, malformed, and inconsistent CSV input without throwing', () => {
    const empty = Papa.parse('', { header: true, skipEmptyLines: 'greedy' })
    expect(empty.data).toEqual([])
    const malformed = Papa.parse('Name,Value\n"Alice,10\n', { header: true, skipEmptyLines: 'greedy' })
    expect(malformed.errors.length).toBeGreaterThan(0)
    const inconsistent = Papa.parse('Name,Value\nAlice,10,extra\nBob', { header: true, skipEmptyLines: 'greedy' })
    expect(inconsistent.errors.some((error) => ['TooManyFields', 'TooFewFields'].includes(error.code))).toBe(true)
  })

  it('rejects corrupted XLSX input instead of accepting it as a dataset', async () => {
    await expect(readXlsxFile(Buffer.from('not an xlsx workbook'))).rejects.toThrow(/Doesn't look like an `.xlsx` file/)
  })

  describe('CSV export safety', () => {
    it('escapes values and neutralizes spreadsheet formulas', () => {
      expect(rowsToCsv([{ Name: '=SUM(A1:A2)', Note: 'say "hi"' }], ['Name', 'Note'])).toBe('"Name","Note"\r\n"\'=SUM(A1:A2)","say ""hi"""')
    })

    it('keeps literal negatives while escaping minus-prefixed expressions', () => {
      expect(rowsToCsv([{ Amount: '-12.5' }, { Amount: '-1+2' }], ['Amount'])).toBe('"Amount"\r\n"-12.5"\r\n"\'-1+2"')
    })

    it('preserves commas, newlines, unicode, empty values, and formula protection', () => {
      expect(rowsToCsv([{
        Name: 'Zoë, "Z"',
        Notes: 'line one\nline two',
        Empty: '',
        Formula: '+CMD|calc',
        NegativeFormula: '-CMD|calc',
      }], ['Name', 'Notes', 'Empty', 'Formula', 'NegativeFormula'])).toBe(
        '"Name","Notes","Empty","Formula","NegativeFormula"\r\n' +
        '"Zoë, ""Z""","line one\nline two","","\'+CMD|calc","\'-CMD|calc"',
      )
    })
  })
})
