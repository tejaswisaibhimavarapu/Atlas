# Genuine screenshot capture guide

Screenshots must be captured from the actual running Atlas application. Do not replace these with mockups or claim illustrative graphics are screenshots.

## Capture checklist

Create `assets/screenshots/` and capture:

1. `01-overview.png` — uploaded demo dataset with KPI cards and charts.
2. `02-quality-audit.png` — completeness/missingness and duplicate checks.
3. `03-exploration.png` — filters and chart configuration.
4. `04-findings.png` — findings with visible evidence and action suggestions.
5. `05-scenario-planner.png` — baseline, assumptions, ROI and sensitivity.
6. `06-ask-atlas.png` — answer to a safe synthetic-data question.
7. `07-analyst-brief.png` — report preview or export result.

## Capture safely

- Use `examples/portfolio-demo.csv` only.
- Use a disposable local demo account; avoid exposing email addresses or secrets.
- Hide browser developer tools, terminal secrets and unrelated tabs.
- Keep a consistent browser viewport (recommended 1440×900).
- Use PNG and crop only browser chrome, not analytical content or results.
- Do not manipulate values or present simulated outcomes as observed business results.

The optional script `scripts/capture-demo-screenshots.mjs` is a starter Playwright capture helper. Adjust the navigation/selector checkpoints to the current UI, then execute against the running app. It is not a substitute for confirming the captured screens visually.


## v1.7.0 screenshot sequence

Capture the filtered workspace showing the Segment Performance & Contribution panel (Region grouped by Revenue), including the contribution and cumulative contribution columns. Capture the guard-message state with a measure that contains negative segment totals if practical. These are authentic screenshots only from the locally running app.
