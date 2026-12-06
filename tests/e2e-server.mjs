import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { unlinkSync } from 'node:fs'

process.env.ATLAS_DB_PATH = join(tmpdir(), `atlas-e2e-${randomUUID()}.db`)
process.env.API_PORT ||= '18787'
process.env.GEMINI_API_KEY = ''
process.env.APP_ORIGIN ||= 'http://127.0.0.1:15173'
process.env.SESSION_SECRET = 'atlas-e2e-session-secret-01234567890123456789'
process.env.NODE_ENV = process.env.ATLAS_E2E_PREVIEW === '1' ? 'production' : 'development'

const { db } = await import('../server.mjs')

const cleanup = () => {
  try { db.close() } catch { /* The process is already exiting. */ }
  for (const suffix of ['', '-wal', '-shm']) {
    try { unlinkSync(`${process.env.ATLAS_DB_PATH}${suffix}`) } catch { /* Files may not have been created. */ }
  }
}
process.on('SIGINT', () => { cleanup(); process.exit(0) })
process.on('SIGTERM', () => { cleanup(); process.exit(0) })
