import type { DatasetRow } from './analysis'

const isRecord = (value: unknown): value is DatasetRow => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Accept a JSON array of records, a single record, or common API wrappers. */
export function normalizeJsonRows(value: unknown): DatasetRow[] {
  if (Array.isArray(value)) return value.filter(isRecord)
  if (!isRecord(value)) return []

  for (const key of ['rows', 'data', 'records', 'results', 'items']) {
    const candidate = value[key]
    if (Array.isArray(candidate)) return candidate.filter(isRecord)
  }

  return Object.keys(value).length ? [value] : []
}


/** Generate unique, non-empty spreadsheet header names without overwriting colliding columns. */
export function makeUniqueHeaders(input: unknown): string[] {
  // Guard against malformed parser/API output; never call .map on a non-array.
  const headers = Array.isArray(input) ? input : []
  const used = new Set<string>()
  return headers.map((value, index) => {
    const base = String(value ?? '').trim() || `Column ${index + 1}`
    let candidate = base
    let suffix = 2
    while (used.has(candidate)) {
      candidate = `${base}_${suffix}`
      suffix += 1
    }
    used.add(candidate)
    return candidate
  })
}

/** Serialize rows safely for spreadsheet applications, neutralizing formula-like cells. */
export function rowsToCsv(rows: DatasetRow[], columns: string[]): string {
  const escape = (value: unknown) => {
    const text = String(value ?? '')
    const trimmed = text.trimStart()
    const negativeNumber = /^-(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?%?$/.test(trimmed.trimEnd())
    const safeText = /^[=+@-]/.test(trimmed) && !negativeNumber ? `'${text}` : text
    return `"${safeText.replaceAll('"', '""')}"`
  }
  return [columns.map(escape).join(','), ...rows.map((row) => columns.map((column) => escape(row[column])).join(','))].join('\r\n')
}
