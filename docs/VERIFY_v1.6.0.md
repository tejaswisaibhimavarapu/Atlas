# v1.6.0 verification status

## Run locally
```bash
npm ci
npm run verify
npm run test:e2e
```
Docker workflow:
```bash
cp .env.example .env
# Set a strong session secret and optionally Gemini key in .env
# Then:
docker compose up --build
```

## Checks performed during packaging
- `node --test tests/*.node.mjs src/lib/scenario-planner.node.mjs`: 38 passed.
- `node scripts/evaluate-offline-ai.mjs`: 42/42 passed.
- `node scripts/check-release-readiness.mjs`: passed, including scenario source/component/test wiring.
- Syntax check of scenario module passed.
- `npm ci` timed out. Build, complete Vitest, lint, dependency audit, Playwright, Docker and deployment/runtime checks remain unverified.
