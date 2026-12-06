import { createHash } from 'node:crypto'
import { applyScope, validateScope } from './src/lib/analytics-scope.mjs'
import { applyQuestionScope, describeScope, isAnalystFollowUp, resolveQuestionScope } from './src/lib/question-scope.mjs'
import { analyticalAnswer, executePlan, planQuestion, supplementalOperations } from './src/lib/analyst-planner.mjs'
import { profileSemantics, semanticRoles } from './src/lib/semantic-profile.mjs'
import dotenv from 'dotenv'
import express from 'express'
import Database from 'better-sqlite3'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { createGeminiRanker } from './src/lib/gemini-ranker.mjs'
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { buildBusinessContext, countDuplicateKeys } from './src/lib/analysis-core.mjs'
import { answerDeterministically } from './src/lib/ai-analysis.mjs'
import { isInsecureSessionSecret } from './src/lib/security-config.mjs'
import { buildEvidenceCatalog, groundedBrief, sensitiveColumnPattern } from './src/lib/grounded-brief.mjs'

// Local env takes precedence over the shared fallback file.
dotenv.config({ path: '.env.local' })
dotenv.config()

const app = express()
const port = Number(process.env.API_PORT ?? 8787)
const model = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash'
const sessionSecret = process.env.SESSION_SECRET ?? 'atlas-development-secret-change-me'
const cookieName = 'atlas_session'
const validRoles = new Set(['Executive', 'Manager', 'Analyst', 'Employee'])
const requestLog = new Map()
const authRequestLog = new Map()
const requestWindowMs = 60_000
const maxRequestsPerWindow = 20
const authWindowMs = 10 * 60_000
const maxAuthRequests = 12
const maxDatasetsPerUser = 25
const maxDatasetBytes = 7_500_000
const gzipMagic = Buffer.from([0x1f, 0x8b])

if (process.env.NODE_ENV === 'production' && (isInsecureSessionSecret(sessionSecret) || !(process.env.APP_ORIGIN || process.env.PUBLIC_APP_ORIGIN))) {
  throw new Error('Production requires a SESSION_SECRET of at least 32 non-default characters, and APP_ORIGIN or PUBLIC_APP_ORIGIN.')
}

mkdirSync('data', { recursive: true })
const db = new Database(process.env.ATLAS_DB_PATH || 'data/atlas.db')
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('upload', 'question')),
    file_name TEXT NOT NULL,
    label TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS activity_user_created_idx ON activity(user_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS datasets_user_created_idx ON datasets(user_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
`)
const datasetColumns = db.prepare('PRAGMA table_info(datasets)').all().map((column) => column.name)
if (!datasetColumns.includes('type_overrides_json')) {
  db.exec('ALTER TABLE datasets ADD COLUMN type_overrides_json TEXT NOT NULL DEFAULT \'{}\'')
}

app.disable('x-powered-by')
app.use('/api', (_request, response, next) => {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  next()
})
app.use('/api', (request, response, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return next()
  const origin = request.get('origin')
  if (!origin) return process.env.NODE_ENV === 'production' ? response.status(403).json({ error: 'Origin header is required for browser mutation requests in production.' }) : next()
  const allowed = new Set([process.env.APP_ORIGIN, process.env.PUBLIC_APP_ORIGIN].filter(Boolean))
  const hostOrigin = `${request.protocol}://${request.get('host')}`
  // In local development, browser requests come from Vite (5173) while
  // the API is reached through its proxy (8787). Allow local Vite origins only
  // outside production; production still requires an explicit configured origin.
  const isLocalDevOrigin = process.env.NODE_ENV !== 'production'
    && /^https?:\/\/(localhost|127\.0\.0\.1):(5173|4173)$/.test(origin)
  if (origin !== hostOrigin && !allowed.has(origin) && !isLocalDevOrigin) {
    return response.status(403).json({ error: 'Request origin is not allowed.' })
  }
  return next()
})
app.use(express.json({ limit: '8mb', strict: true }))

app.get('/api/health', (request, response) => {
  try {
    db.prepare('SELECT 1').get()
    return response.json({ status: 'ok', service: 'atlas-api', geminiConfigured: Boolean(process.env.GEMINI_API_KEY), model })
  } catch {
    return response.status(503).json({ status: 'error', service: 'atlas-api' })
  }
})

const setSession = (response, user) => {
  const sessionId = randomUUID()
  const expiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Math.floor(Date.now() / 1000))
  db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(sessionId, user.id, expiresAt)
  const token = jwt.sign({ userId: user.id, username: user.username, sid: sessionId }, sessionSecret, { expiresIn: '7d' })
  response.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`)
}

const clearSession = (response) => response.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`)

const revokeCurrentSession = (request) => {
  try {
    const token = cookies(request)[cookieName]
    if (!token) return
    const session = jwt.verify(token, sessionSecret)
    if (typeof session.sid === 'string') db.prepare('DELETE FROM sessions WHERE id = ?').run(session.sid)
  } catch { /* Expired or malformed cookies are cleared regardless. */ }
}

const cookies = (request) => Object.fromEntries((request.headers.cookie ?? '').split(';').filter(Boolean).map((part) => {
  const index = part.indexOf('=')
  return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1))]
}))

const requireUser = (request, response, next) => {
  try {
    const token = cookies(request)[cookieName]
    if (!token) return response.status(401).json({ error: 'Sign in required.' })
    const session = jwt.verify(token, sessionSecret)
    if (typeof session.sid !== 'string') return response.status(401).json({ error: 'Session is no longer valid.' })
    const activeSession = db.prepare('SELECT id FROM sessions WHERE id = ? AND user_id = ? AND expires_at > ?').get(session.sid, session.userId, Math.floor(Date.now() / 1000))
    if (!activeSession) return response.status(401).json({ error: 'Session is no longer valid.' })
    const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(session.userId)
    if (!user) return response.status(401).json({ error: 'Session is no longer valid.' })
    request.user = user
    return next()
  } catch {
    return response.status(401).json({ error: 'Sign in required.' })
  }
}

const recordActivity = db.prepare('INSERT INTO activity (user_id, type, file_name, label, role) VALUES (?, ?, ?, ?, ?)')

function decodeDatasetRows(storedValue) {
  const buffer = Buffer.isBuffer(storedValue)
    ? storedValue
    : storedValue instanceof Uint8Array
      ? Buffer.from(storedValue)
      : Buffer.from(String(storedValue ?? ''), 'utf8')
  if (buffer.byteLength > maxDatasetBytes) throw new Error('The saved dataset exceeds the configured size limit.')
  const isGzip = buffer.length >= 2 && buffer.subarray(0, 2).equals(gzipMagic)
  const jsonBuffer = isGzip
    ? gunzipSync(buffer, { maxOutputLength: maxDatasetBytes })
    : buffer
  if (jsonBuffer.byteLength > maxDatasetBytes) throw new Error('The decompressed dataset exceeds the configured size limit.')
  const parsed = JSON.parse(jsonBuffer.toString('utf8'))
  if (!Array.isArray(parsed) || parsed.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new Error('The saved dataset does not contain valid row objects.')
  }
  return parsed
}

function allowRateLimitedRequest(store, key, windowMs, maximum) {
  const now = Date.now()
  const recent = (store.get(key) ?? []).filter((timestamp) => now - timestamp < windowMs)
  if (recent.length >= maximum) {
    store.set(key, recent)
    return false
  }
  if (!store.has(key) && store.size >= 5000) {
    for (const [storedKey, timestamps] of store) {
      if (!timestamps.some((timestamp) => now - timestamp < windowMs)) store.delete(storedKey)
      if (store.size <= 4000) break
    }
  }
  if (!store.has(key) && store.size >= 5000) return false
  recent.push(now)
  store.set(key, recent)
  return true
}

const authRateLimit = (request, response, next) => {
  if (!allowRateLimitedRequest(authRequestLog, request.ip ?? 'unknown', authWindowMs, maxAuthRequests)) {
    return response.status(429).json({ error: 'Too many sign-in attempts. Wait a few minutes and try again.' })
  }
  return next()
}

app.post('/api/auth/register', authRateLimit, async (request, response) => {
  const username = typeof request.body?.username === 'string' ? request.body.username.trim() : ''
  const password = typeof request.body?.password === 'string' ? request.body.password : ''
  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || password.length < 8 || bcrypt.truncates(password)) {
    return response.status(400).json({ error: 'Use a username with 3-40 letters, numbers, dots, dashes, or underscores and a password with at least 8 characters and at most 72 UTF-8 bytes.' })
  }
  try {
    const passwordHash = await bcrypt.hash(password, 12)
    const result = db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, passwordHash)
    const user = { id: Number(result.lastInsertRowid), username }
    setSession(response, user)
    return response.status(201).json({ user })
  } catch (error) {
    if (String(error).includes('UNIQUE')) return response.status(409).json({ error: 'That username is already in use.' })
    return response.status(500).json({ error: 'Could not create the account.' })
  }
})

app.post('/api/auth/login', authRateLimit, async (request, response) => {
  const username = typeof request.body?.username === 'string' ? request.body.username.trim() : ''
  const password = typeof request.body?.password === 'string' ? request.body.password : ''
  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || password.length < 1 || password.length > 200) {
    return response.status(400).json({ error: 'Enter a valid username and a password of at most 200 characters.' })
  }
  const user = db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?').get(username)
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return response.status(401).json({ error: 'Username or password is incorrect.' })
  setSession(response, user)
  return response.json({ user: { id: user.id, username: user.username } })
})

app.post('/api/auth/logout', (request, response) => {
  revokeCurrentSession(request)
  clearSession(response)
  return response.status(204).end()
})

app.delete('/api/auth/account', requireUser, (request, response) => {
  db.prepare('DELETE FROM users WHERE id = ?').run(request.user.id)
  clearSession(response)
  return response.status(204).end()
})

app.get('/api/auth/me', requireUser, (request, response) => response.json({ user: request.user }))

app.get('/api/activity', requireUser, (request, response) => {
  const rows = db.prepare('SELECT id, type, file_name AS fileName, label, role, created_at AS at FROM activity WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100').all(request.user.id)
  return response.json({ activity: rows })
})

app.get('/api/datasets/latest', requireUser, (request, response) => {
  const dataset = db.prepare('SELECT id, file_name AS fileName, file_type AS fileType, data_json AS dataJson, type_overrides_json AS typeOverridesJson, created_at AS at FROM datasets WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1').get(request.user.id)
  if (!dataset) return response.json({ dataset: null })
  const { dataJson, typeOverridesJson, ...metadata } = dataset
  try {
    return response.json({ dataset: { ...metadata, rows: decodeDatasetRows(dataJson), typeOverrides: JSON.parse(typeOverridesJson || '{}') } })
  } catch {
    return response.status(500).json({ error: 'The saved dataset could not be read. Upload it again.' })
  }
})

app.get('/api/datasets', requireUser, (request, response) => {
  const datasets = db.prepare('SELECT id, file_name AS fileName, file_type AS fileType, created_at AS at, length(data_json) AS sizeBytes FROM datasets WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(request.user.id)
  return response.json({ datasets })
})

app.get('/api/datasets/:id', requireUser, (request, response) => {
  const dataset = db.prepare('SELECT id, file_name AS fileName, file_type AS fileType, data_json AS dataJson, type_overrides_json AS typeOverridesJson, created_at AS at FROM datasets WHERE id = ? AND user_id = ?').get(request.params.id, request.user.id)
  if (!dataset) return response.status(404).json({ error: 'Dataset not found.' })
  const { dataJson, typeOverridesJson, ...metadata } = dataset
  try {
    return response.json({ dataset: { ...metadata, rows: decodeDatasetRows(dataJson), typeOverrides: JSON.parse(typeOverridesJson || '{}') } })
  } catch {
    return response.status(500).json({ error: 'The saved dataset could not be read. Upload it again.' })
  }
})

app.post('/api/datasets', requireUser, (request, response) => {
  const { fileName, fileType, rows, typeOverrides } = request.body ?? {}
  if (typeof fileName !== 'string' || !fileName.trim() || typeof fileType !== 'string' || !Array.isArray(rows) || rows.length === 0) {
    return response.status(400).json({ error: 'A non-empty file name, file type, and dataset row array are required.' })
  }
  if (rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
    return response.status(400).json({ error: 'Every dataset row must be a JSON object.' })
  }
  const allowedTypes = new Set(['numeric', 'date', 'categorical'])
  const overrideJson = JSON.stringify(Object.fromEntries(Object.entries(typeOverrides && typeof typeOverrides === 'object' && !Array.isArray(typeOverrides) ? typeOverrides : {}).filter(([column, type]) => typeof column === 'string' && typeof type === 'string' && allowedTypes.has(type)).slice(0, 100)))
  const dataJson = JSON.stringify(rows)
  if (Buffer.byteLength(dataJson, 'utf8') > maxDatasetBytes) return response.status(413).json({ error: 'This local demo supports datasets up to 7.5 MB after parsing. Reduce the file size and upload it again.' })
  const datasetCount = db.prepare('SELECT COUNT(*) AS count FROM datasets WHERE user_id = ?').get(request.user.id).count
  if (datasetCount >= maxDatasetsPerUser) return response.status(429).json({ error: `Each account can store up to ${maxDatasetsPerUser} dataset versions.` })
  const compressedData = gzipSync(Buffer.from(dataJson, 'utf8'))
  const result = db.prepare('INSERT INTO datasets (user_id, file_name, file_type, data_json, type_overrides_json) VALUES (?, ?, ?, ?, ?)').run(request.user.id, fileName.slice(0, 255), fileType.slice(0, 20), compressedData, overrideJson)
  return response.status(201).json({ datasetId: Number(result.lastInsertRowid) })
})

app.delete('/api/datasets/:id', requireUser, (request, response) => {
  const result = db.prepare('DELETE FROM datasets WHERE id = ? AND user_id = ?').run(request.params.id, request.user.id)
  if (!result.changes) return response.status(404).json({ error: 'Dataset not found.' })
  return response.status(204).end()
})

app.post('/api/activity', requireUser, (request, response) => {
  const { type, fileName, label, role } = request.body ?? {}
  if (!['upload', 'question'].includes(type) || typeof fileName !== 'string' || typeof label !== 'string' || !validRoles.has(role)) return response.status(400).json({ error: 'Invalid activity record.' })
  recordActivity.run(request.user.id, type, fileName.slice(0, 255), label.slice(0, 2000), role)
  return response.status(201).json({ ok: true })
})

app.patch('/api/datasets/:id/preferences', requireUser, (request, response) => {
  const saved = db.prepare('SELECT data_json AS dataJson FROM datasets WHERE id = ? AND user_id = ?').get(request.params.id, request.user.id)
  if (!saved) return response.status(404).json({ error: 'Dataset not found.' })
  let rows
  try { rows = decodeDatasetRows(saved.dataJson) } catch { return response.status(500).json({ error: 'The saved dataset could not be read.' }) }
  const availableColumns = new Set(rows.flatMap((row) => Object.keys(row)))
  const allowedTypes = new Set(['numeric', 'date', 'categorical'])
  const typeOverrides = Object.fromEntries(Object.entries(request.body?.typeOverrides && typeof request.body.typeOverrides === 'object' && !Array.isArray(request.body.typeOverrides) ? request.body.typeOverrides : {}).filter(([column, type]) => availableColumns.has(column) && typeof type === 'string' && allowedTypes.has(type)).slice(0, 100))
  db.prepare('UPDATE datasets SET type_overrides_json = ? WHERE id = ? AND user_id = ?').run(JSON.stringify(typeOverrides), request.params.id, request.user.id)
  return response.json({ typeOverrides })
})

const analysisCache = new Map()
function getAnalysis(key, rows, typeOverrides, keep) {
  const cached = analysisCache.get(key)
  if (cached && cached.expires > Date.now()) return cached.context
  const context = buildBusinessContext(rows, typeOverrides)
  if (keep) {
    analysisCache.delete(key)
    if (analysisCache.size >= 6) analysisCache.delete(analysisCache.keys().next().value)
    analysisCache.set(key, { context, expires: Date.now() + 180_000 })
  }
  return context
}
function readAnalystContext(token, binding) {
  if (typeof token !== 'string' || token.length > 8192) return null
  try {
    const result = jwt.verify(token, sessionSecret, { audience: 'atlas-analyst', algorithms: ['HS256'] })
    return result.binding === binding ? result.anchor : null
  } catch {
    return null
  }
}

app.post('/api/ask', requireUser, async (request, response) => {
  const clientKey = request.ip ?? 'unknown'
  if (!allowRateLimitedRequest(requestLog, `${request.user.id}:${clientKey}`, requestWindowMs, maxRequestsPerWindow)) {
    return response.status(429).json({ error: 'Too many questions. Please wait a minute before trying again.' })
  }

  const { question, role, datasetId, reportMode = false, useGemini = false, depth = 'Standard' } = request.body ?? {}
  const validDepths = new Set(['Quick', 'Standard', 'Deep'])
  if (typeof reportMode !== 'boolean' || typeof useGemini !== 'boolean') return response.status(400).json({ error: 'Report and Gemini options must be boolean.' })
  if (!validDepths.has(depth)) return response.status(400).json({ error: 'Choose Quick, Standard, or Deep analysis depth.' })
  const requestedKeyColumns = Array.isArray(request.body?.keyColumns) ? request.body.keyColumns.filter((column) => typeof column === 'string').slice(0, 20) : []
  const rawTypeOverrides = request.body?.typeOverrides && typeof request.body.typeOverrides === 'object' && !Array.isArray(request.body.typeOverrides) ? request.body.typeOverrides : {}
  if (typeof question !== 'string' || !question.trim() || question.length > 2000) {
    return response.status(400).json({ error: 'Questions must be between 1 and 2,000 characters.' })
  }
  if (!validRoles.has(role)) return response.status(400).json({ error: 'Choose a valid Atlas role before asking a question.' })
  if (!Number.isSafeInteger(Number(datasetId)) || Number(datasetId) < 1) {
    return response.status(400).json({ error: 'Save the dataset before asking Atlas a question.' })
  }

  // The server is the source of truth: never trust metrics or summaries sent by the browser.
  const saved = db.prepare('SELECT id, file_name AS fileName, data_json AS dataJson, type_overrides_json AS typeOverridesJson FROM datasets WHERE id = ? AND user_id = ?').get(Number(datasetId), request.user.id)
  if (!saved) return response.status(404).json({ error: 'The selected saved dataset was not found. Reopen or upload the dataset again.' })
  let rows
  try {
    rows = decodeDatasetRows(saved.dataJson)
  } catch {
    return response.status(500).json({ error: 'The saved dataset could not be read. Upload it again.' })
  }
  const availableColumns = new Set(rows.reduce((columns, row) => { for (const column of Object.keys(row)) columns.add(column); return columns }, new Set()))
  if (rows.length * availableColumns.size > 2_000_000) return response.status(413).json({ error: 'Ask Atlas supports up to two million cells per saved dataset.' })
  const allowedTypes = new Set(['numeric', 'date', 'categorical'])
  let savedTypeOverrides = {}
  try { savedTypeOverrides = JSON.parse(saved.typeOverridesJson || '{}') } catch { savedTypeOverrides = {} }
  const typeOverrides = Object.fromEntries(Object.entries({ ...savedTypeOverrides, ...rawTypeOverrides }).filter(([column, type]) => availableColumns.has(column) && allowedTypes.has(type)).slice(0, 100))
  const requestedSemantic = request.body?.semanticOverrides
  const semanticOverrides = Object.fromEntries(Object.entries(requestedSemantic && typeof requestedSemantic === 'object' && !Array.isArray(requestedSemantic) ? requestedSemantic : {})
    .filter(([column, semantic]) => availableColumns.has(column) && semanticRoles.includes(semantic)).slice(0, 100))
  let scope
  try { scope = validateScope(request.body?.scope, availableColumns) } catch (error) {
    return response.status(400).json({ error: error.message })
  }
  const sensitiveColumns = [...availableColumns].filter((column) => sensitiveColumnPattern.test(column))
  if (sensitiveColumns.length && !request.body?.scope) {
    return response.status(400).json({ error: 'Potentially sensitive fields were detected. Use the local workspace scope for analysis.' })
  }
  const scopeId = JSON.stringify(scope)
  const binding = createHash('sha256').update(JSON.stringify([request.user.id, saved.id, scope, typeOverrides, semanticOverrides])).digest('base64url')
  const baseKey = JSON.stringify([request.user.id, saved.id, typeOverrides])
  const fullContext = getAnalysis(baseKey, rows, typeOverrides, rows.length <= 20_000)
  const profile = profileSemantics(fullContext, rows, semanticOverrides)
  const suppliedAnchor = readAnalystContext(request.body?.conversationToken, binding)
  const localQuestion = reportMode && request.body?.scope ? 'Summarize this dataset and identify the most important findings.' : question.trim()
  const previous = !reportMode && isAnalystFollowUp(localQuestion) ? suppliedAnchor : null
  const resolved = reportMode ? { question: localQuestion, filters: [] } : resolveQuestionScope(localQuestion, rows, profile, scope, previous)
  const dashboardRows = applyScope(rows, scope, profile.filter((field) => field.role === 'date').map((field) => field.column))
  const scopedRows = resolved.reason ? [] : applyQuestionScope(dashboardRows, resolved.filters)
  const source = { fileName: saved.fileName, rows: scopedRows.length, totalRows: rows.length,
    scope: scope.mode === 'filtered' ? 'filtered-view' : 'saved-dataset', filters: scope, questionFilters: resolved.filters,
    effectiveFilters: [...describeScope(scope), ...resolved.filters.flatMap(describeScope)] }
  if (!scopedRows.length) {
    const answer = resolved.reason ?? 'No rows match the selected workspace and question filters. Review the restrictions and try again.'
    return response.json({ kind: 'abstain', origin: 'deterministic', deterministic: true, source, answer, evidence: { columns: [], calculation: 'Scope validation against the owned dataset.' } })
  }
  const scopedAnalysis = () => scopedRows === rows ? fullContext
    : getAnalysis(baseKey + scopeId, scopedRows, typeOverrides, !resolved.filters.length && rows.length <= 20_000)
  const legacyBrief = !request.body?.scope && /^what are sales\??$/i.test(localQuestion)
  const plan = (!reportMode || request.body?.scope) && !legacyBrief ? planQuestion(resolved.question, profile, previous, role) : null
  const rank = useGemini && !sensitiveColumns.length && process.env.GEMINI_API_KEY ? createGeminiRanker(process.env.GEMINI_API_KEY, model) : undefined
  if (plan) {
    const context = plan.operations.some(({ kind }) => kind === 'quality') || (rank && plan.operations.length > 1) ? scopedAnalysis() : null
    let facts = executePlan(plan, { rows: scopedRows, context, profile })
    const local = analyticalAnswer(plan, facts, { role, fileName: saved.fileName, rows: scopedRows.length })
    let origin = 'deterministic'
    let effectivePlan = plan
    let fallback = useGemini && !rank ? (sensitiveColumns.length ? 'sensitive-fields' : 'not-configured') : null
    // Rank vetted numeric findings only. Questions, labels, scope values and conversation tokens stay local.
    if (rank && facts.length > 1) {
      const safe = buildEvidenceCatalog(context, scopedRows, role)
      const safeColumns = new Set(safe.flatMap((item) => item.columns))
      const categories = { metric: 'metric', margin: 'metric', trend: 'trend', relationship: 'association' }
      const optional = supplementalOperations(plan, profile)
        .filter((op) => [op.measure, op.dimension].every((column) => !column || safeColumns.has(column)))
      const allowed = new Map(optional.map((op, index) => ['p' + (index + 1), op]))
      const catalog = facts.filter((fact) => categories[fact.operation] && fact.columns.every((column) => safeColumns.has(column)))
        .map((fact) => ({ ...fact, category: categories[fact.operation] }))
      if (catalog.length) for (const [id, op] of allowed) {
        catalog.push({ id, category: op.category, columns: [], calculation: 'Candidate supplemental analysis', values: { scopedRows: context.rows } })
      }
      if (catalog.length > 1) {
        const ranked = await groundedBrief({ catalog, role, depth, fileName: saved.fileName, rank, purpose: plan.intent })
        fallback = ranked.fallback
        if (ranked.origin === 'hybrid') {
          const order = new Map(ranked.findings.map((fact, index) => [fact.id, index]))
          const extra = ranked.findings.flatMap((fact) => allowed.has(fact.id) ? [allowed.get(fact.id)] : []).slice(0, 2)
          const additions = executePlan({ ...plan, operations: extra }, { rows: scopedRows, context, profile })
          effectivePlan = { ...plan, operations: [...plan.operations, ...extra] }
          // Keep the lead answer and never let the provider edit calculations.
          facts = [facts[0], ...facts.slice(1).sort((a, b) => (order.get(a.id) ?? 1e6) - (order.get(b.id) ?? 1e6)),
            ...additions.map((fact, index) => ({ ...fact, id: 'f' + (facts.length + index + 1) }))]
          origin = 'hybrid'
        }
      }
    }
    const output = origin === 'hybrid' ? analyticalAnswer(effectivePlan, facts, { role, fileName: saved.fileName, rows: scopedRows.length }) : local
    const anchor = output.anchor ?? (resolved.filters.length && output.kind !== 'abstain' ? {} : null)
    const conversationToken = anchor ? jwt.sign({ binding, anchor: { ...anchor, restrictions: resolved.filters, aggregation: plan.operations[0]?.aggregation } }, sessionSecret, { audience: 'atlas-analyst', expiresIn: '4h' }) : null
    const { anchor: _anchor, ...responseData } = output
    if (resolved.filters.length) {
      responseData.evidence.filters = resolved.filters.flatMap(({ category }) => category ? [{ ...category, operator: 'equals', matchedRows: scopedRows.length }] : [])
    }
    recordActivity.run(request.user.id, 'question', saved.fileName, question.trim(), role)
    return response.json({ ...responseData, origin, fallback, deterministic: origin === 'deterministic', conversationToken,
      supplementalOperations: effectivePlan.operations.slice(plan.operations.length).map(({ kind }) => kind),
      source: { ...source, columns: output.evidence.columns } })
  }
  const context = scopedAnalysis()
  rows = scopedRows
  const availableKeyColumns = new Set(context.columnNames)
  const keyColumns = [...new Set(requestedKeyColumns.map((column) => column.trim()).filter((column) => column && availableKeyColumns.has(column)))]
  const businessKeyDuplicates = countDuplicateKeys(rows, keyColumns)
  if (!context.rows || !context.columns) return response.status(400).json({ error: 'The saved dataset has no usable rows or columns.' })
  const deterministic = reportMode ? { kind: 'report' } : answerDeterministically({ rows, context, question: resolved.question, fileName: saved.fileName })
  recordActivity.run(request.user.id, 'question', saved.fileName, question.trim(), role)
  if (!reportMode && deterministic.kind !== 'needs-ai') {
    return response.json({
      kind: deterministic.kind, origin: 'deterministic', deterministic: true, answer: deterministic.answer,
      source: { ...source, columns: deterministic.evidence.columns }, evidence: deterministic.evidence,
    })
  }
  if (!reportMode && !/^(summarize|review|explain|what stands out|what are sales|which areas need attention)\b/i.test(question.trim())) {
    return response.json({
      kind: 'abstain', origin: 'deterministic', deterministic: true,
      answer: 'This question did not match a supported calculation. Ask for a total, average, grouped comparison, monthly trend or Pearson correlation, or generate a workspace brief.',
      source: { ...source, columns: [] }, evidence: deterministic.evidence,
    })
  }

  const catalog = buildEvidenceCatalog(context, rows, role, businessKeyDuplicates)
  const brief = await groundedBrief({ catalog, role, depth, fileName: saved.fileName, rank })
  const columns = [...new Set(brief.findings.flatMap((item) => item.columns))]
  return response.json({
    ...brief, fallback: brief.fallback ?? (useGemini && !rank ? (sensitiveColumns.length ? 'sensitive-fields' : 'not-configured') : null),
    kind: 'brief', deterministic: brief.origin === 'deterministic', source: { ...source, columns },
    evidence: { columns, calculation: 'Server-calculated evidence catalog with referenced findings.' },
  })
})

app.use((error, _request, response, next) => {
  if (response.headersSent) return next(error)
  if (error?.type === 'entity.too.large') return response.status(413).json({ error: 'The request is too large. Reduce the dataset size and try again.' })
  if (error instanceof SyntaxError && 'body' in error) return response.status(400).json({ error: 'The request body contains invalid JSON.' })
  console.error('Unhandled Atlas API error:', error instanceof Error ? error.message : error)
  return response.status(500).json({ error: 'Atlas could not complete the request. Please retry.' })
})

if (process.env.NODE_ENV !== 'test') app.listen(port, () => console.log(`Atlas API listening on http://localhost:${port}`))

export { app, db }
