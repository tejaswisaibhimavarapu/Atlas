# Atlas AI Analytics v1.7.0 — Segment intelligence

## New product feature
- Added **Segment Performance & Contribution Explorer** to the filtered dashboard.
- Select a dimension and measure to rank segments by total, valid row count, average, min and max.
- When group totals are non-negative and the grand total is positive, report contribution and cumulative contribution (Pareto-style) percentages. Otherwise, percentages are suppressed and the reason is displayed.
- CSV export quotes fields and prefixes spreadsheet-formula-like labels to reduce CSV formula injection risk.
- Missing or unparseable measure values are excluded and counted; segment labels use a stable tie-break ordering.
- Added 6 dependency-free tests covering grouping, exclusions, negative values, limit/ties, CSV safety and invalid inputs.

## Demo data
- Added `examples/atlas-retail-360.csv`: 360 deterministic synthetic order records with revenue, cost, marketing spend and profit fields. Several intentional data-quality review cases are documented; this is not real business data.

## Portfolio support
- Updated README feature/workflow/demo references and interview/demo materials.
- Updated package and lock version to 1.7.0.

## Validation status
- Node core tests: 44 passed.
- Offline AI evaluation: 42 passed.
- Release readiness script: pending rerun after v1.7.0 checker updates.
- Full npm install/build, Vitest, lint, audit, browser E2E, Docker runtime and deployment are not claimed verified in this environment.
