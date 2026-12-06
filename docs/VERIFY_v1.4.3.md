# v1.4.3 verification record

This release includes a Markdown analyst brief exporter and a release-structure checker. Run these commands from the project root on Node 22.12+:

```bash
npm ci
npm test
npm run eval:ai:offline
npm run lint
npm run build
npm audit --omit=dev
npm run check:release
npm run test:e2e
```

The container packaging process does not establish successful npm installation, browser tests, Docker runtime, live deployment, or security audit. These must be performed locally or in CI and the results recorded truthfully.

## New feature
Use **Export analyst brief** in the workspace. The Markdown file contains a dataset label and timestamp, completeness/duplicate/outlier/type-review signals, selected numeric summaries, group and trend summaries when computed, recommendations for review, and method limitations. It is a descriptive report, not a causal analysis or automated decision-maker.
