# Atlas v1.3.2 — Verification Report (historical release record)

These results apply only to the archived v1.3.2 source. See [VERIFICATION.md](./VERIFICATION.md) for current results.

## Passed in this environment
- `node --test tests/*.node.mjs`: 13/13 tests passed.
- `node --check server.mjs`, `node --check src/lib/analysis-core.mjs`, `node --check src/lib/security-config.mjs`, and `node --check scripts/evaluate-ai.mjs` passed.
- ZIP integrity check passed after packaging.
- The supplied `superstore.xlsx` was inspected: Orders has 9,994 data rows and 21 columns; the compact serialized rows are 5,362,596 bytes, under the 7.5 MB save limit and 8 MB JSON body limit.
- The analysis core processed those rows in the current Node environment and reported 11 missing cells, 99.99% completeness, and 744 Order Date/Ship Date ordering violations among 9,994 comparable rows.

## Not verified
- Full `npm test` (Vitest and API integration tests), `npm run lint`, and `npm run build` could not run because project dependencies are not installed. Offline installation failed because the npm cache lacks a required package; a previous network install attempt timed out.
- Browser end-to-end upload through `read-excel-file`, Express/SQLite persistence, and dashboard rendering was not run.
- Live Gemini evaluation was not run and requires a valid API key and network access.

Do not interpret the core test results as proof that the complete application is release-ready. The next verification must be a clean dependency install followed by the full test, lint, build, and browser workflow.
