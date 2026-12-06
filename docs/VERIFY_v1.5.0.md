# v1.5.0 Verification status

## New product feature
- Deterministic decision-insight engine: category distribution, missingness, robust deviation, strong association, and neutral fallback.
- Overview dashboard rendering: each finding shows a type, description, evidence, and suggested next action.
- Findings are based on the current filtered rows and context, not on generated claims from an LLM.

## Verification commands
Run from the project root, using Node >=22.12:

```sh
npm ci
npm test
npm run eval:ai:offline
npm run lint
npm run build
npm audit --omit=dev
npm run check:release
npm run test:e2e
```

Docker verification: `docker compose up --build`, then exercise the app and verify persistence after restart.

**Release review environment limitation:** This archive update was performed without a complete dependency installation. The new insight engine was checked using direct Node execution and ZIP integrity, but the full Vitest/build/lint/audit/Playwright/Docker sequence has not been verified here. Do not treat the structure checker as runtime proof.
