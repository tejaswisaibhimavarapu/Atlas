import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { existsSync, rmSync } from 'node:fs'
import path from 'node:path'
import request from 'supertest'

const databasePath = path.resolve('data', `atlas-test-${process.pid}.db`)
for (const suffix of ['', '-wal', '-shm']) {
  const staleFile = `${databasePath}${suffix}`
  if (existsSync(staleFile)) rmSync(staleFile)
}
process.env.NODE_ENV = 'test'
process.env.ATLAS_DB_PATH = databasePath
process.env.SESSION_SECRET = 'test-session-secret'
process.env.GEMINI_API_KEY = ''

const { mockRank } = vi.hoisted(() => ({ mockRank: vi.fn() }))
vi.mock('./lib/gemini-ranker.mjs', () => ({ createGeminiRanker: () => mockRank }))

// The API is JavaScript and is validated at runtime by this integration suite.
// @ts-expect-error server.mjs is JavaScript and does not ship a declaration file.
const { app, db } = await import('../server.mjs')

describe('Atlas API', () => {
  const client = request.agent(app)
  let datasetId: number

  beforeAll(async () => {
    await client.post('/api/auth/register').send({ username: `test-user-${process.pid}`, password: 'test-password' }).expect(201)
  })

  it('reports API health without requiring authentication', async () => {
    const health = await request(app).get('/api/health').expect(200)
    expect(health.body.status).toBe('ok')
    expect(health.body.service).toBe('atlas-api')
    expect(health.headers['cache-control']).toBe('no-store')
    expect(health.headers['x-content-type-options']).toBe('nosniff')
  })

  afterAll(() => {
    db.close()
    for (const suffix of ['', '-wal', '-shm']) {
      const file = `${databasePath}${suffix}`
      if (existsSync(file)) rmSync(file)
    }
  })


  it('returns JSON for malformed request bodies and rejects disallowed browser origins', async () => {
    const malformed = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{broken').expect(400)
    expect(malformed.headers['content-type']).toContain('application/json')
    expect(malformed.body.error).toContain('invalid JSON')
    expect(malformed.headers['x-content-type-options']).toBe('nosniff')
    await request(app).post('/api/auth/login').set('Origin', 'https://attacker.example').send({ username: 'test-user', password: 'x' }).expect(403)
  })

  it('rejects new passwords that exceed the bcrypt byte limit', async () => {
    await request(app).post('/api/auth/register').send({ username: 'byte-limit-test', password: '\u00e9'.repeat(37) }).expect(400)
  })

  it('protects private routes until a session exists', async () => {
    await request(app).get('/api/datasets').expect(401)
    await request(app).get('/api/activity').expect(401)
    await request(app).get('/api/auth/me').expect(401)
    await request(app).get('/api/datasets/latest').expect(401)
    await request(app).post('/api/ask').send({ question: 'What is the total Sales?', datasetId: 1, role: 'Analyst' }).expect(401)
    await request(app).get('/api/datasets/1').set('Cookie', 'atlas_session=not-a-valid-token').expect(401)
  })

  it('persists, lists, opens, and deletes an owned dataset', async () => {
    const rows = [{ Region: 'West', Sales: 100 }, { Region: 'East', Sales: 220 }]
    const invalidPayload = await client.post('/api/datasets').send({ fileName: 'invalid.json', fileType: 'JSON', rows: [{ Sales: 10 }, null] }).expect(400)
    expect(invalidPayload.body.error).toContain('Every dataset row')
    await client.post('/api/datasets').send({ fileName: '', fileType: 'JSON', rows }).expect(400)
    await client.post('/api/datasets').send({ fileName: 'empty.json', fileType: 'JSON', rows: [] }).expect(400)
    const create = await client.post('/api/datasets').send({ fileName: 'sales.json', fileType: 'JSON', rows }).expect(201)
    datasetId = create.body.datasetId
    const stored = db.prepare('SELECT data_json AS dataJson FROM datasets WHERE id = ?').get(datasetId)
    expect(Buffer.isBuffer(stored.dataJson)).toBe(true)
    expect(stored.dataJson[0]).toBe(0x1f)
    expect(stored.dataJson[1]).toBe(0x8b)

    const list = await client.get('/api/datasets').expect(200)
    expect(list.body.datasets).toHaveLength(1)
    expect(list.body.datasets[0].fileName).toBe('sales.json')

    const opened = await client.get(`/api/datasets/${datasetId}`).expect(200)
    expect(opened.body.dataset.rows).toEqual(rows)
    expect(opened.body.dataset.dataJson).toBeUndefined()
    expect(opened.body.dataset.typeOverrides).toEqual({})
    await client.patch(`/api/datasets/${datasetId}/preferences`).send({ typeOverrides: { Sales: 'numeric', Region: 'categorical', Unknown: 'date' } }).expect(200)
    const reopenedWithPreferences = await client.get(`/api/datasets/${datasetId}`).expect(200)
    expect(reopenedWithPreferences.body.dataset.typeOverrides).toEqual({ Sales: 'numeric', Region: 'categorical' })

    // Browser-supplied summaries are not sufficient: Ask Atlas must reference an owned saved dataset.
    await client.post('/api/ask').send({ question: 'What are sales?', role: 'Analyst', context: { rows: 999, columns: 999 } }).expect(400)
    const brief = await client.post('/api/ask').send({ question: 'What are sales?', role: 'Analyst', datasetId, useGemini: true, context: { rows: 999, columns: 999 } }).expect(200)
    expect(brief.body).toMatchObject({ kind: 'brief', origin: 'deterministic', fallback: 'not-configured', source: { rows: 2, scope: 'saved-dataset' } })
    expect(brief.body.findings[0].values.rows).toBe(2)
    const response = await client.post('/api/ask').send({ question: 'Total Sales where Region = East', role: 'Executive', datasetId }).expect(200)
    expect(response.body).toMatchObject({ kind: 'answer', origin: 'deterministic', evidence: { values: { sum: 220, count: 1 }, filters: [{ column: 'Region', value: 'East' }] } })
    const unsupported = await client.post('/api/ask').send({ question: 'What is the median shipping delay in minutes?', role: 'Analyst', datasetId, useGemini: true }).expect(200)
    expect(unsupported.body).toMatchObject({ kind: 'abstain', origin: 'deterministic' })
    const sensitive = await client.post('/api/datasets').send({ fileName: 'sensitive.json', fileType: 'JSON', rows: [{ Region: 'West', SSN: '123-45-6789', Sales: 10 }] }).expect(201)
    await client.post('/api/ask').send({ question: 'Summarize this', role: 'Analyst', datasetId: sensitive.body.datasetId }).expect(400)
    await client.delete(`/api/datasets/${sensitive.body.datasetId}`).expect(204)

    const secondClient = request.agent(app)
    await secondClient.post('/api/auth/register').send({ username: `other-user-${process.pid}`, password: 'test-password' }).expect(201)
    await secondClient.get(`/api/datasets/${datasetId}`).expect(404)
    await secondClient.patch(`/api/datasets/${datasetId}/preferences`).send({ typeOverrides: { Sales: 'numeric' } }).expect(404)
    await secondClient.delete(`/api/datasets/${datasetId}`).expect(404)
    await secondClient.post('/api/ask').send({ question: 'What are sales?', role: 'Analyst', datasetId }).expect(404)

    await client.delete(`/api/datasets/${datasetId}`).expect(204)
    await client.get(`/api/datasets/${datasetId}`).expect(404)
  })

  it('intersects explicit restrictions and binds inherited question filters to the saved dataset and dashboard scope', async () => {
    const scopedClient = request.agent(app)
    await scopedClient.post('/api/auth/register').send({ username: 'scoped-test-' + process.pid, password: 'test-password' }).expect(201)
    const data = await scopedClient.post('/api/datasets').send({ fileName: 'scope.json', fileType: 'JSON', rows: [
      { Region: 'East', Category: 'Office', Sales: 180, Discount: 0.2 },
      { Region: 'East', Category: 'Office', Sales: 220, Discount: 0.25 },
      { Region: 'West', Category: 'Technology', Sales: 100, Discount: 0.1 },
    ] }).expect(201)
    const id = data.body.datasetId
    const scope = { mode: 'complete' }
    const run = (question: string, settings = {}) => scopedClient.post('/api/ask').send({ question, datasetId: id, role: 'Analyst', scope, ...settings }).expect(200)
    const east = await run('What are total sales for East?')
    expect(east.body).toMatchObject({ kind: 'answer', source: { rows: 2, effectiveFilters: ['Region = East'] }, evidence: { values: { sum: 400 } } })
    const conversationToken = east.body.conversationToken
    expect(typeof conversationToken).toBe('string')
    const inherited = await run('And what is the average?', { conversationToken })
    expect(inherited.body).toMatchObject({ source: { rows: 2 }, evidence: { values: { average: 200 } } })
    const replaced = await run('What about West?', { conversationToken })
    expect(replaced.body).toMatchObject({ source: { rows: 1 }, evidence: { values: { sum: 100 } } })
    const standalone = await run('What are total sales?', { conversationToken })
    expect(standalone.body).toMatchObject({ source: { rows: 3, effectiveFilters: [] }, evidence: { values: { sum: 500 } } })
    const strict = await run('What are total sales for East with Discount > 20%?')
    expect(strict.body).toMatchObject({ source: { rows: 1, effectiveFilters: ['Region = East', 'Discount > 20%'] }, evidence: { values: { sum: 220 } } })
    const westScope = { mode: 'filtered', category: { column: 'Region', value: 'West' } }
    const conflict = await run('Total sales in East', { scope: westScope })
    expect(conflict.body).toMatchObject({ kind: 'abstain', source: { rows: 0 } })
    expect(conflict.body.answer).toMatch(/conflict on Region/)
    const differentScope = await run('And what is total Sales?', { scope: westScope, conversationToken })
    expect(differentScope.body).toMatchObject({ source: { rows: 1, questionFilters: [] }, evidence: { values: { sum: 100 } } })
    const forged = await run('And what is total Sales?', { conversationToken: conversationToken + 'x' })
    expect(forged.body).toMatchObject({ source: { rows: 3, questionFilters: [] }, evidence: { values: { sum: 500 } } })
    await scopedClient.delete('/api/datasets/' + id).expect(204)
  })

  it('recomputes scoped evidence and binds follow-up context to ownership, dataset, and scope', async () => {
    const rows = Array.from({ length: 36 }, (_, index) => ({
      Region: index % 2 ? 'East' : 'West',
      Sales: index + 10, Profit: index % 4 + 1,
      'Order Date': index < 18 ? '2024-01-10' : '2024-02-10',
      Comment: 'untrusted-private-sample',
    }))
    const first = await client.post('/api/datasets').send({ rows, fileType: 'JSON', fileName: 'analyst-scope.json' }).expect(201)
    const second = await client.post('/api/datasets').send({ rows, fileType: 'JSON', fileName: 'other-context.json' }).expect(201)
    const datasetId = first.body.datasetId
    const scope = { mode: 'filtered', category: { column: 'Region', value: 'East' }, number: { column: 'Sales', min: 15, max: 30 } }
    const filtered = rows.filter((row) => row.Region === 'East' && row.Sales >= 15 && row.Sales <= 30)
    const send = (payload: Record<string, unknown>) => client.post('/api/ask').send({ datasetId, role: 'Analyst', scope, ...payload })
    const calculated = await send({ question: 'What are my total sales?', rows: [{ Sales: 999999 }] }).expect(200)
    expect(calculated.body.source).toMatchObject({ rows: filtered.length, totalRows: rows.length, scope: 'filtered-view' })
    expect(calculated.body.evidence.values.sum).toBe(filtered.reduce((sum, row) => sum + row.Sales, 0))
    const conversationToken = calculated.body.conversationToken
    expect(conversationToken).toBeTypeOf('string')
    const followed = await send({ question: 'And the average?', conversationToken }).expect(200)
    expect(followed.body.evidence.values.average).toBe(filtered.reduce((sum, row) => sum + row.Sales, 0) / filtered.length)
    const otherDataset = await send({ question: 'And the average?', conversationToken, datasetId: second.body.datasetId }).expect(200)
    expect(otherDataset.body.intent).toBe('clarify')
    const otherScope = await send({ question: 'And the average?', conversationToken, scope: { mode: 'complete' } }).expect(200)
    expect(otherScope.body.intent).toBe('clarify')
    const empty = await send({ question: 'What are my total sales?', scope: { mode: 'filtered', category: { column: 'Region', value: 'none' } } }).expect(200)
    expect(empty.body).toMatchObject({ kind: 'abstain', source: { rows: 0 } })
    await send({ question: 'What are my total sales?', scope: { mode: 'filtered', number: { column: 'Unknown', min: 0 } } }).expect(400)

    mockRank.mockRejectedValueOnce(Object.assign(new Error('mock service unavailable'), { status: 401 }))
    process.env.GEMINI_API_KEY = 'mock-test-only'
    try {
      const recovered = await send({ question: 'How can I improve my sales? private-question-marker', useGemini: true, scope: { mode: 'complete' } }).expect(200)
      expect(recovered.body).toMatchObject({ origin: 'deterministic', fallback: 'service-error', kind: 'analysis' })
      expect(recovered.body.findings.some((finding: { action: unknown }) => finding.action)).toBe(true)
      expect(mockRank).toHaveBeenCalledTimes(1)
      const payload = mockRank.mock.calls[0][0].contents
      for (const value of ['private-question-marker', 'untrusted-private-sample', 'East', 'analyst-scope.json']) expect(payload).not.toContain(value)
      mockRank.mockImplementationOnce(({ contents }) => {
        const candidates = JSON.parse(contents).candidates as { id: string; category: string }[]
        const candidate = candidates.find((item) => item.category === 'screen-for-outliers')
        return Promise.resolve(JSON.stringify({ evidenceIds: [candidate?.id] }))
      })
      const assisted = await send({ question: 'How can I improve my sales?', useGemini: true, scope: { mode: 'complete' } }).expect(200)
      expect(assisted.body.origin).toBe('hybrid')
      expect(assisted.body.operations).toContain('anomaly')
      expect(assisted.body.findings.find((finding: { operation: string }) => finding.operation === 'anomaly').columns).toEqual(['Sales'])
      const metric = assisted.body.findings.find((finding: { operation: string }) => finding.operation === 'metric')
      expect(metric.values.sum).toBe(rows.reduce((sum, row) => sum + row.Sales, 0))
    } finally {
      process.env.GEMINI_API_KEY = ''
      mockRank.mockReset()
    }
    await client.delete('/api/datasets/' + datasetId).expect(204)
    await client.delete('/api/datasets/' + second.body.datasetId).expect(204)
  })

  it('revokes the active session on logout, even if the old cookie is replayed', async () => {
    const login = await request(app).post('/api/auth/login').send({ username: `test-user-${process.pid}`, password: 'test-password' }).expect(200)
    const cookie = String(login.headers['set-cookie']?.[0] ?? '').split(';')[0]
    expect(cookie).toContain('atlas_session=')
    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(204)
    await request(app).get('/api/activity').set('Cookie', cookie).expect(401)
  })

  it('rejects expired sessions and does not expose authentication secrets', async () => {
    const login = await request(app).post('/api/auth/login').send({ username: `test-user-${process.pid}`, password: 'test-password' }).expect(200)
    const cookie = String(login.headers['set-cookie']?.[0] ?? '').split(';')[0]
    db.prepare('UPDATE sessions SET expires_at = 0 WHERE user_id = (SELECT id FROM users WHERE username = ?)').run(`test-user-${process.pid}`)
    await request(app).get('/api/activity').set('Cookie', cookie).expect(401)
    const failedLogin = await request(app).post('/api/auth/login').send({ username: `test-user-${process.pid}`, password: 'wrong-password' }).expect(401)
    expect(JSON.stringify(failedLogin.body)).not.toContain('wrong-password')
    expect(JSON.stringify(failedLogin.body)).not.toContain('test-session-secret')
    expect(JSON.stringify(failedLogin.body)).not.toContain('password_hash')
  })

  it('deletes the authenticated account and its owned data', async () => {
    await client.post('/api/auth/login').send({ username: `test-user-${process.pid}`, password: 'test-password' }).expect(200)
    await client.delete('/api/auth/account').expect(204)
    await client.get('/api/activity').expect(401)
  })
})
