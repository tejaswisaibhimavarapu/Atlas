import { access, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'
const required = [
  'server.mjs', 'PROJECT_COMPLETION_REPORT.md', 'src/lib/grounded-brief.mjs', 'src/App.tsx', 'src/lib/analysis-core.mjs', 'src/lib/analyst-brief.mjs', 'src/lib/decision-insights.mjs', 'tests/decision-insights.node.mjs',
  'Dockerfile.api', 'Dockerfile.web', 'docker-compose.yml', 'nginx.conf', '.env.example',
  '.github/workflows/ci.yml', 'tests/analysis-core.node.mjs', 'tests/analyst-brief.node.mjs',
  'tests/e2e/atlas.spec.ts', 'tests/e2e/product.spec.ts', 'scripts/evaluate-analyst.mjs', 'scripts/evaluate-offline-ai.mjs',
  'docs/VERIFY_v1.6.0.md', 'docs/RELEASE_NOTES_v1.6.0.md', 'src/lib/scenario-planner.mjs', 'src/lib/scenario-planner.node.mjs', 'src/components/ScenarioPlanner.tsx', 'src/lib/segment-analysis.mjs', 'src/lib/segment-analysis.d.mts', 'src/components/SegmentAnalysisPanel.tsx', 'tests/segment-analysis.node.mjs',
]
const missing = []
for (const file of required) { try { await access(file, constants.R_OK) } catch { missing.push(file) } }
if (missing.length) { console.error('Release structure check failed. Missing files:'); missing.forEach((file) => console.error(` - ${file}`)); process.exit(1) }
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const compose = await readFile('docker-compose.yml', 'utf8')
const workflow = await readFile('.github/workflows/ci.yml', 'utf8')
const e2e = await readFile('tests/e2e/atlas.spec.ts', 'utf8')
const envExample = await readFile('.env.example', 'utf8')
const app = await readFile('src/App.tsx', 'utf8')
const checks = [
  ['Node engine declared', Boolean(pkg.engines?.node)],
  ['Registry tarball versions match lock metadata', Object.values(lock.packages ?? {}).every((entry) => !entry.resolved?.endsWith('.tgz') || entry.resolved.endsWith('-' + entry.version + '.tgz'))],
  ['Package and lock versions match', pkg.version === lock.version && pkg.version === lock.packages?.['']?.version],
  ['Production API image exists', compose.includes('Dockerfile.api')], ['Web image exists', compose.includes('Dockerfile.web')],
  ['CI runs tests', workflow.includes('npm test')], ['CI runs build', workflow.includes('npm run build')],
  ['CI runs production audit', workflow.includes('npm audit --omit=dev')], ['CI installs Playwright browser', workflow.includes('playwright install')],
  ['CI runs E2E tests', workflow.includes('npm run test:e2e')], ['E2E covers upload and analysis', e2e.includes('uploads') && e2e.includes('analyzes')],
  ['Verification script exists', Boolean(pkg.scripts?.verify)], ['Example environment documents session secret', envExample.includes('SESSION_SECRET=')],
  ['Analyst brief export is wired into app', app.includes('createAnalystBrief') && app.includes('exportAnalystBrief')],
  ['Analyst brief test included in core suite', pkg.scripts?.['test:core']?.includes('tests/*.node.mjs')],
  ['Decision insights wired into dashboard', app.includes('generateDecisionInsights') && app.includes('Signals to investigate')],
  ['Decision insights tests included in core suite', pkg.scripts?.['test:core']?.includes('tests/*.node.mjs')],
  ['Scenario planner wired into dashboard', app.includes('ScenarioPlanner')],
  ['Scenario tests included in core suite', pkg.scripts?.['test:core']?.includes('scenario-planner.node.mjs')],
  ['Segment analysis wired into dashboard', app.includes('SegmentAnalysisPanel')],
  ['Segment analysis tests included in core suite', pkg.scripts?.['test:core']?.includes('tests/*.node.mjs')],
]
const failed = checks.filter(([, ok]) => !ok)
checks.forEach(([label, ok]) => console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`))
if (failed.length) process.exitCode = 1
else console.log(`Structure/readiness checks passed for Atlas v${pkg.version}. This is not a build, runtime, E2E, or security verification.`)
