import { parseDate, toFiniteNumber } from './analysis-core.mjs'

export function validateScope(input, columns) {
  if (input == null || input.mode === 'complete') return { mode: 'complete' }
  if (!input || input.mode !== 'filtered') throw new Error('Choose the current filtered view or the complete dataset.')
  const scope = { mode: 'filtered' }
  const field = (value) => typeof value === 'string' && columns.has(value)
  if (input.search != null && input.search !== '') {
    if (typeof input.search !== 'string' || input.search.length > 200) throw new Error('Search must be at most 200 characters.')
    if (input.search.trim()) scope.search = input.search.trim()
  }
  if (input.category != null) {
    if (!field(input.category.column) || typeof input.category.value !== 'string' || input.category.value.length > 500) throw new Error('Choose a valid category and value.')
    scope.category = { column: input.category.column, value: input.category.value }
  }
  if (input.number != null) {
    const { column, min, max, minOpen, maxOpen } = input.number
    if (!field(column) || (min != null && !Number.isFinite(min)) || (max != null && !Number.isFinite(max)) || (min != null && max != null && min > max)) throw new Error('Enter a valid numeric range for a saved field.')
    scope.number = { column, min: min ?? null, max: max ?? null, ...(minOpen === true && { minOpen }), ...(maxOpen === true && { maxOpen }) }
  }
  if (input.date != null) {
    const { column, from, to } = input.date
    const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && parseDate(value)?.toISOString().slice(0, 10) === value
    if ((column != null && !field(column)) || (from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) throw new Error('Enter a valid date range for a saved field.')
    scope.date = { column: column ?? null, from: from || '', to: to || '' }
  }
  return scope
}

export function applyScope(rows, scope, dateColumns = []) {
  if (scope.mode !== 'filtered' || (!scope.search && !scope.category && !scope.date && !scope.number)) return rows
  const search = scope.search?.toLowerCase()
  const from = scope.date?.from ? Date.parse(scope.date.from) : -Infinity
  const until = scope.date?.to ? Date.parse(scope.date.to) + 86_400_000 : Infinity
  const dateFields = scope.date?.column ? [scope.date.column] : dateColumns
  return rows.filter((row) => {
    if (search && !Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(search))) return false
    if (scope.category && String(row[scope.category.column] ?? '') !== scope.category.value) return false
    if (scope.number) {
      const value = toFiniteNumber(row[scope.number.column])
      if (value === null || value < (scope.number.min ?? -Infinity) || value > (scope.number.max ?? Infinity)) return false
      if ((scope.number.minOpen && value === scope.number.min) || (scope.number.maxOpen && value === scope.number.max)) return false
    }
    if (scope.date) {
      let earliest = Infinity
      for (const column of dateFields) {
        const date = parseDate(row[column])
        if (date) earliest = Math.min(earliest, date.getTime())
      }
      if (earliest < from || earliest >= until) return false
    }
    return true
  })
}
