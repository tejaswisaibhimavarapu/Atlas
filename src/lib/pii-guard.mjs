const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const phonePattern = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/
const creditCardPattern = /\b(?:\d[ -]*?){13,16}\b/
const nationalIdPattern = /\b(?:\d{3}[- ]?\d{2}[- ]?\d{4}|\d{4}[ -]?\d{4}[ -]?\d{4})\b/
const piiPatterns = [emailPattern, phonePattern, creditCardPattern, nationalIdPattern]
const isObject = (value) => value !== null && typeof value === 'object'

function isPiiValue(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return false
  const text = String(value).trim()
  return text.length > 0 && piiPatterns.some((pattern) => pattern.test(text))
}

function columnNamesFromRows(sampleRows) {
  const columns = new Set()
  for (const row of Array.isArray(sampleRows) ? sampleRows : []) {
    if (!isObject(row) || Array.isArray(row)) continue
    for (const column of Object.keys(row)) columns.add(column)
  }
  return [...columns]
}

function maskValue(value) {
  const text = String(value)
  if (emailPattern.test(text.trim())) {
    const [local, domain] = text.trim().split('@')
    return `${local.slice(0, 1)}***@${domain}`
  }
  if (text.length <= 4) return '***'
  return `${text.slice(0, 2)}***${text.slice(-2)}`
}

function sanitizeValue(value, redactedColumns, key = '') {
  if (redactedColumns.has(key) && (typeof value === 'string' || typeof value === 'number')) return maskValue(value)
  if (typeof value === 'string') {
    if (isPiiValue(value)) return maskValue(value)
    return value
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, (match) => maskValue(match))
      .replace(phonePattern, (match) => maskValue(match))
      .replace(creditCardPattern, (match) => maskValue(match))
      .replace(nationalIdPattern, (match) => maskValue(match))
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, redactedColumns))
  if (isObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, sanitizeValue(item, redactedColumns, name)]))
  }
  return value
}

function removeRedactedColumns(value, redactedColumns) {
  if (Array.isArray(value)) return value.map((item) => removeRedactedColumns(item, redactedColumns))
  if (!isObject(value)) return value
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !redactedColumns.has(key))
    .map(([key, item]) => [key, removeRedactedColumns(item, redactedColumns)]))
}

/**
 * Removes high-confidence PII columns from analytical context and masks any
 * remaining matching values. The model receives summaries, never raw samples.
 */
export function sanitizeContext(compactContext, sampleRows) {
  const redactedColumns = new Set(columnNamesFromRows(sampleRows)
    .filter((column) => (Array.isArray(sampleRows) ? sampleRows : []).some((row) => isObject(row) && isPiiValue(row[column]))))
  const sanitized = removeRedactedColumns(compactContext, redactedColumns)
  return sanitizeValue(sanitized, redactedColumns)
}

export { isPiiValue, maskValue }
