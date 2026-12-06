# Atlas — Release gate and next iteration

This document is a quality gate, not a promise that the project is production-ready. Prioritize correctness and evidence over adding features.

## Included in v1.3.2

- Safer numeric parsing: rejects ambiguous comma/space groupings instead of silently changing values.
- Manual numeric/date/categorical overrides for field typing, recalculating browser metrics and the server-side Gemini context. Overrides are persisted with saved datasets and restored after reopening.
- Per-field numeric/date parse rates, non-empty counts, and heuristic/manual classification indicators.
- Business-key duplicate detection for user-selected columns, case/space normalized string keys, with rows missing key components reported separately.
- Business-key results and type overrides included in the Ask Atlas context and version-5 JSON reports.
- Spreadsheet header normalization prevents duplicate or blank XLSX headers from overwriting columns.
- Consistent JSON API errors for malformed and oversized bodies; mutation Origin checks; production session-secret validation that rejects documented placeholders.
- Descriptive numeric profile (mean, median, interpolated quartiles, population standard deviation, valid count) with an in-dashboard table and explicit method notes in exports.
- Per-field missing rate, precise completeness percentages, and heuristic before/after event-date checks.
- Reuses the computed business context in the dashboard to avoid repeating the main row analysis pass.
- Dependency-free core tests, a deterministic offline AI evaluator with 42 cases, a five-iteration local benchmark, isolated Playwright workflows, and an optional Gemini evaluation script.

## Verification status for this archive

- Current verification: `npm test` and `npm run test` pass with 37 Vitest/API tests and 29 Node tests; `npm run eval:ai:offline` passes 42/42 cases; `npm run test:e2e` passes 2 isolated browser tests with the installed browser override; lint, build, production audit, and archive validation pass. The default E2E command requires the Playwright-managed browser installation. `npm run eval:ai` remains optional and requires a Gemini API key.
- `node --check server.mjs`, `node --check src/lib/analysis-core.mjs`, and `node --check scripts/evaluate-ai.mjs`: syntax checks.
- `npm run benchmark` reports warm-up, median, minimum, and maximum timings for 100, 1,000, 5,000, and 10,000 rows. These are local measurements, not before-and-after performance claims.
- `npm run eval:ai`: optional; requires a valid `GEMINI_API_KEY` and sends one request per evaluation case to Gemini. Do not claim it passed unless its output shows all cases passing.
- Browser E2E: 2 isolated Playwright workflows pass for registration, login failure, CSV upload, filtering, chart navigation, deterministic Ask Atlas, export, refresh/reopen, unsupported files, and logout. Broader JSON/XLSX and network-failure coverage remains future work.

## Before public deployment

1. Install dependencies from the lockfile and run the full tests, lint, and production build. Fix all failures.
2. Perform browser end-to-end checks with representative CSV, JSON, and XLSX fixtures, including duplicate and blank headers. Verify every exported total against known expected values.
3. Run the optional AI evaluation and retain its real output. Add cases for wrong units, missing fields, mixed date formats, negative profit, and conflicting source values before relying on AI answers.
4. Test account isolation, logout cookie replay, invalid JSON, oversized requests, allowed/blocked origins, expired sessions, and account deletion.
5. For a hosted production environment, use a managed database or durable storage, shared rate limiting, explicit deployment-origin configuration, CSRF review, privacy/retention controls, monitoring, and a threat model.
6. Add screenshots and demo evidence only from the actual running build. Never invent performance metrics, usage, or test results.

## Known limitations

- Completeness means non-blank cells / total cells, not correctness or overall data quality.
- Field detection remains heuristic; persisted overrides are restored for saved datasets.
- Business-key duplicates depend on selected fields and string normalization; they do not prove duplicate business events. Rows with missing key components are excluded and counted separately.
- IQR outliers may be valid observations. Pearson correlation is association, not causation.
- The model receives bounded summaries, not every raw row. It can still make mistakes. The optional AI evaluation is a small smoke test, not a statistical reliability study.
- SQLite, in-memory rate limiting, and the current dataset limits suit a local portfolio demo better than a multi-user production deployment.
- Active search, categorical/date filters, and sorting recalculate the visible dashboard context; Ask Atlas intentionally uses the complete saved dataset. PDF reporting, multi-sheet Excel selection, and advanced heatmap/box-plot views remain incomplete.


## Upload workflow hotfix (v1.3.2)

- Shows explicit upload stage/status feedback.
- Supports serialized datasets up to 7.5 MB (API JSON parser up to 8 MB).
- Remaining improvement: move heavy local profiling into a Web Worker if larger files still block the UI during analysis.
