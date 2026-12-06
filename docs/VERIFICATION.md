# Atlas — Current verification record

This record summarizes the current local release verification for the checked-out source. It is evidence for this local environment, not a production deployment certification or a formal security certification.

## Passed

- `npm test` and `npm run test`: 37 Vitest/API tests and 29 Node tests passed.
- `npm run eval:ai:offline`: 42/42 structured deterministic AI cases passed.
- `npm run benchmark`: passed with two warm-ups and five measured iterations for each required dataset size; these are local measurements, not before-and-after claims.
- `PLAYWRIGHT_BROWSER_PATH=<installed Chromium/Chrome> npm run test:e2e`: 2/2 isolated Chromium workflows passed using a temporary SQLite database. The default `npm run test:e2e` requires the Playwright-managed browser installed with `npx playwright install chromium`; it was blocked in this environment because the managed headless-shell binary was unavailable.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm audit --omit=dev`: 0 production vulnerabilities.
- `npm run package:release`: archive created and validated; the command reports the current file count (the latest run reported 63 files), `.github/workflows/ci.yml` was included, and there were zero nested ZIPs or forbidden entries.
- CI workflow includes `npm run eval:ai:offline` and `npm audit --omit=dev`; GitHub Actions has not been run from this environment.
- `node --check server.mjs`: passed.
- `node --check src/lib/analysis-core.mjs`: passed.
- `node --check src/lib/security-config.mjs`: passed.
- `node --check scripts/evaluate-ai.mjs`: passed.
- TypeScript/TSX syntax transpilation using the globally available TypeScript compiler: passed for application source files. This is syntax validation only, not a full project type-check.
- Spreadsheet header normalization smoke test: passed for duplicate and blank header collisions.
- Archive integrity is checked after packaging.

## Blocked or incomplete in this environment

- `npm run eval:ai`: requires a configured Gemini API key and makes one external model call per evaluation case.
- Broader browser coverage for JSON/XLSX uploads, network failures, unauthorized access, and failed exports remains incomplete.

## Interpretation

The passed commands are verified for this source checkout and environment. They do not prove production deployment readiness, comprehensive security, or live Gemini quality. Live Gemini evaluation was not run because no API key was configured; no external model calls were made.


## v1.3.2 audit fixes

- Added a visible phase progress bar for preparation, reading, analysis, and saving, plus persistent success/failure status text. Empty-state upload errors are rendered instead of being hidden.
- Completeness retains two decimal places; the supplied workbook now shows 99.99% rather than a misleading 100%.
- Added heuristic Order Date → Ship Date consistency warnings. The supplied workbook has 744 rows where Ship Date precedes Order Date.
- Production startup rejects the `.env.example` session-secret placeholder.
- JSON export schema advanced to version 5.
- Increased the JSON body limit to 8 MB and the saved dataset payload limit to 7.5 MB so the supplied 9,994-row Superstore Orders sheet fits within the configured limits.
- Upload progress is displayed before the synchronous analysis pass; this improves feedback but does not make analysis itself run in a background worker.
