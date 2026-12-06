import dotenv from 'dotenv'
import { performance } from 'node:perf_hooks'
import { buildBusinessContext } from '../src/lib/analysis-core.mjs'
import { createGeminiRanker } from '../src/lib/gemini-ranker.mjs'
import { buildEvidenceCatalog, groundedBrief } from '../src/lib/grounded-brief.mjs'

dotenv.config({ path: '.env.local', quiet: true })
dotenv.config({ quiet: true })
if (process.env.ATLAS_LIVE_EVAL !== '1' || !process.env.GEMINI_API_KEY) {
  console.log(JSON.stringify({ suite: 'live-gemini', status: 'skipped', reason: 'Requires ATLAS_LIVE_EVAL=1 and GEMINI_API_KEY.' }))
  process.exit(0)
}
const rows = Array.from({ length: 24 }, (_, i) => ({
  Sales: 100 + i * 2, Profit: 30 + i, Date: i < 12 ? '2024-01-15' : '2024-02-15',
}))
const context = buildBusinessContext(rows)
const rank = createGeminiRanker(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL ?? 'gemini-2.5-flash')
const results = []
for (const role of ['Executive', 'Analyst']) {
  const catalog = buildEvidenceCatalog(context, rows, role)
  const start = performance.now()
  const brief = await groundedBrief({ catalog, role, depth: 'Quick', rank, fileName: 'synthetic-eval.csv' })
  const grounded = brief.findings.every((item) => catalog.includes(item))
  results.push({ role, liveSelectionAccepted: brief.origin === 'hybrid', grounded, fallback: brief.fallback, latencyMs: performance.now() - start })
}
console.log(JSON.stringify({ suite: 'live-gemini', results }, null, 2))
if (results.some(({ liveSelectionAccepted, grounded }) => !liveSelectionAccepted || !grounded)) process.exitCode = 1
