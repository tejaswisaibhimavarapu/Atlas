import { applyScope, validateScope } from './analytics-scope.mjs'

const words = (value) => String(value).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().replace(/\s+/g, ' ').toLowerCase()
const unquote = (value) => value.trim().replace(/^["'](.*)["']$/, '$1')
const categoryRoles = new Set(['dimension', 'boolean', 'entity', 'identifier', 'high-cardinality', 'unknown'])
const fieldNames = {
  region: /region|territory/,
  category: /category|product type/,
  segment: /segment|customer type/,
  customers: /segment|customer type/,
  customer: /segment|customer type/,
}
const dateFormat = '\\d{4}-\\d{2}-\\d{2}'
const interval = new RegExp('^(?:from |between )?(' + dateFormat + ')\\s+(?:to|through|until|and)\\s+(' + dateFormat + ')(?:\\s+(?:on|by|using)\\s+(.+))?$', 'i')
const comparison = /^(.*?)\s*(>=|<=|>|<|above|over|below|under|at least|at most)\s*(-?\d+(?:\.\d+)?)\s*(%)?$/i
const marker = /\s+(for|in|from|within|during|between|with|where)\s+/gi

export function isAnalystFollowUp(question) {
  return /^(?:and|now|what about|why)\b|\b(?:that (?:result|region|group|segment)|this group)\b/i.test(question.trim())
}

function dateFilter(term, profile) {
  const span = term.match(interval)
  const year = term.match(/^(?:the year )?(\d{4})(?:\s+(?:on|using)\s+(.+))?$/i)
  const day = new RegExp('^' + dateFormat + '$').test(term)
  if (!span && !year && !day) return null
  const dates = profile.filter(({ role }) => role === 'date')
  const named = span?.[3] ?? year?.[2]
  const preferred = dates.filter(({ column }) => /\b(?:order|event|transaction|period) date\b/.test(words(column)))
  const selected = named ? dates.filter(({ column }) => words(column) === words(named)) : preferred.length === 1 ? preferred : dates
  if (selected.length !== 1) throw new Error('Name a date field for that period. ' + (dates.length ? 'Available fields are ' + dates.map(({ column }) => column).join(', ') + '.' : 'There is no recognized date field.'))
  const from = span?.[1] ?? (year ? year[1] + '-01-01' : term)
  const to = span?.[2] ?? (year ? year[1] + '-12-31' : term)
  return { date: { column: selected[0].column, from, to } }
}

function restriction(term, rows, profile) {
  const date = dateFilter(term, profile)
  if (date) return date
  const numeric = term.match(comparison)
  if (numeric) {
    const [, left, operator, input, percent] = numeric
    const fields = profile.filter(({ numeric: isNumeric, column, role }) => isNumeric && !categoryRoles.has(role) && words(column) === words(left))
    if (fields.length !== 1) throw new Error('Name the numeric field for “' + term + '”.')
    const [field] = fields
    if (percent && field.unit === 'number') throw new Error(field.column + ' has no confirmed percentage scale.')
    const value = Number(input) / (percent && field.unit === 'fraction' ? 100 : 1)
    const lower = /^(?:>|>=|above|over|at least)$/i.test(operator)
    const inclusive = /^(?:>=|<=|at least|at most)$/i.test(operator)
    return { number: { column: field.column, ...(lower ? { min: value, minOpen: !inclusive } : { max: value, maxOpen: !inclusive }) }, label: field.column + ' ' + operator + ' ' + input + (percent || '') }
  }

  const equality = term.match(/^(.+?)\s*=\s*(.+)$/)
  const value = unquote(equality ? equality[2] : term).replace(/^the\s+/i, '')
  const suffix = value.match(/^(.+?)\s+(region|category|segment|customers?)$/i)
  const prefix = value.match(/^(region|category|segment)\s+(.+)$/i)
  const fields = profile.filter(({ role, column }) => categoryRoles.has(role) && (!equality || words(column) === words(equality[1])))
  const match = (candidates, sought) => candidates.flatMap(({ column }) => {
    const values = new Set()
    for (const row of rows) {
      if (row[column] != null && String(row[column]).trim().toLowerCase() === sought.trim().toLowerCase()) values.add(String(row[column]))
    }
    return [...values].map((item) => ({ column, value: item }))
  })
  const hint = suffix?.[2] ?? prefix?.[1]
  const matches = !equality && hint
    ? match(fields.filter(({ column }) => fieldNames[hint.toLowerCase()].test(words(column))), suffix?.[1] ?? prefix[2])
    : match(fields, value)
  if (matches.length === 1) return { category: matches[0] }
  if (matches.length > 1) throw new Error('“' + value + '” matches multiple saved values. Specify the field and value, such as ' + matches[0].column + ' = ' + matches[0].value.trim() + '.')
  throw new Error('I could not match “' + term + '” to a saved filter. Specify the field and value, or use Explore Data for this restriction.')
}

function incompatible(filters) {
  for (const [index, a] of filters.entries()) {
    for (const b of filters.slice(index + 1)) {
      if (a.category && a.category.column === b.category?.column && a.category.value !== b.category.value) return a.category.column
      if (a.date && a.date.column === b.date?.column && ((a.date.from && b.date.to && a.date.from > b.date.to) || (b.date.from && a.date.to && b.date.from > a.date.to))) return a.date.column
      if (a.number && a.number.column === b.number?.column) {
        const separated = (lower, upper) => lower.min != null && upper.max != null
          && (lower.min > upper.max || (lower.min === upper.max && (lower.minOpen || upper.maxOpen)))
        if (separated(a.number, b.number) || separated(b.number, a.number)) return a.number.column
      }
    }
  }
  return null
}

export function describeScope(scope) {
  return [
    scope.search && 'Search = ' + scope.search,
    scope.category && scope.category.column + ' = ' + scope.category.value,
    scope.date && (scope.date.column || 'Date') + ' ' + [scope.date.from && 'from ' + scope.date.from, scope.date.to && 'through ' + scope.date.to].filter(Boolean).join(' '),
    scope.label || (scope.number && [scope.number.min != null && scope.number.column + (scope.number.minOpen ? ' > ' : ' ≥ ') + scope.number.min, scope.number.max != null && scope.number.column + (scope.number.maxOpen ? ' < ' : ' ≤ ') + scope.number.max].filter(Boolean).join(', ')),
  ].filter(Boolean)
}

export function resolveQuestionScope(question, rows, profile, dashboard, previous) {
  const inherited = isAnalystFollowUp(question) ? previous?.restrictions ?? [] : []
  const clean = question.trim().replace(/[?!.]+$/, '')
    .replace(/\s+(?:in|for|from|within)\s+(?:this dataset|the dataset|this business|the current view|all (?:records|rows)|improvement)$/i, '')
    .replace(/\s+with\s+(?:actionable recommendations|recommendations|next steps)$/i, '')
  const matching = [...clean.matchAll(marker)]
  const first = matching[0]
  const short = !first && previous?.measure ? clean.match(/^what about\s+(?!(?:the )?(?:average|total|minimum|maximum|result)\b)(.+)$/i)?.[1] : null
  const shortFollowUp = short && !profile.some(({ column, numeric }) => numeric && words(column) === words(short.replace(/^the\s+/i, '')))
  const base = first ? clean.slice(0, first.index).trim() : shortFollowUp ? 'What about the result' : clean
  let filters = inherited
  try {
    if (/\b(?:except|excluding|ignoring|previous quarter|last \d+|(?:after|before|since|on)\s+\d{4}-\d{2}-\d{2})\b/i.test(clean))
      throw new Error('That restriction is unsupported here. Set the intended range in Explore Data and use Current filtered view.')
    if (!first && /[<>]|\b(?:19|20)\d{2}\b/.test(clean) && !shortFollowUp)
      throw new Error('State the range as a filter, such as “during 2024” or “with Discount > 20%”.')
    if (first || shortFollowUp) {
      const trailing = shortFollowUp ? short : clean.slice(first.index + first[0].length)
      const terms = trailing
        .split(/(?:,\s*|\s+and\s+(?!\d{4}-\d{2}-\d{2}\b)|\s+(?=(?:for|in|during|with|where|between)\s+))/i)
        .map((part) => part.trim())
        .filter(Boolean)
      if (terms.length > 6) throw new Error('Use at most six restrictions in one question.')
      const columns = new Set(profile.map(({ column }) => column))
      const resolved = terms.map((part, index) => {
        const term = index ? part.replace(/^(?:for|in|from|within|during|with|where)\s+/i, '') : part
        const input = restriction(term, rows, profile)
        return { ...validateScope({ mode: 'filtered', ...input }, columns), ...(input.label && { label: input.label }) }
      })
      // A follow-up can replace a previous question constraint on the same field.
      const keys = (item) => [item.category?.column, item.date?.column, item.number?.column].filter(Boolean)
      const replaced = new Set(resolved.flatMap(keys))
      filters = [...inherited.filter((item) => keys(item).every((key) => !replaced.has(key))), ...resolved]
      if (filters.length > 6) throw new Error('Use at most six restrictions in one question.')
    }
    const conflict = incompatible([dashboard, ...filters])
    if (conflict) throw new Error('The selected filters conflict on ' + conflict + '. Change the workspace filter or revise the question.')
    return { question: base, filters }
  } catch (error) {
    return { question: base, filters, reason: error.message }
  }
}

export function applyQuestionScope(rows, restrictions) {
  return restrictions.reduce((selected, scope) => applyScope(selected, scope), rows)
}
