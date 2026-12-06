# ATLAS final correctness and release report

27 November 2026 · ATLAS v2.3.0

## Reproduced regressions and verified results

The original results came from the running local API. Expected values were calculated independently from the synthetic fixtures. The retail fixture has 9,994 rows and 21 fields. The marketing and warehouse fixtures have 96 and 80 rows respectively.

| Question or workflow | Before | After |
| --- | --- | --- |
| Total sales for East | 4,243,661.25 across all 9,994 rows | **1,407,123.75 across 2,498 rows**, matching the East dashboard and showing ``Region = East`` |
| Average sales in East | Asked the user to apply a dashboard filter | **563.30** across the same 2,498 rows. An explicit follow-up inherits the East filter |
| What is CTR? / How can I improve CTR? | Direct question abstained. Improvement used the arithmetic mean of 3.83% | Both use **3.09%** (5,160 clicks ÷ 167,180 impressions), the dashboard ratio of sums. **3.83%** remains available as the explicitly requested arithmetic mean |
| How can I improve customer satisfaction? | Returned sales findings and recommendations | Explains the missing satisfaction measure and identifies survey data or scores needed to evaluate it |
| How many customers do we have? | Abstained | Counts **781 distinct Customer IDs** in the full retail fixture |
| What is total discount? | Returned an average discount of 15.71% | Explains why adding rates does not produce a meaningful total. Recorded monetary discounts remain additive |
| Scenario planner with East active | The hypothetical baseline profit lacked a clear historical comparison | Shows **79,823.14** in recorded profit, **5.71%** paired historical margin, and **562,849.50** in modeled baseline profit at the illustrative 60% cost rate. The browser changed the cost assumption to 55% and checked the recomputed CSV against the fixture |

Full retail sales remain 4,243,661.25. Regression cases verified combined category, segment, date and numeric restrictions, strict percentage thresholds, inclusive UTC date intervals, and rejection of conflicting or unresolved filters. The API signs inherited filters and rejects reuse across a mismatched account, dataset or base scope. A standalone question starts from the selected dashboard scope. [Scope resolver](src/lib/question-scope.mjs) · [API integration tests](src/server.test.ts)

The planner distinguishes record counts from distinct identifiers and recognizes unavailable concepts including churn, retention, acquisition cost, inventory turnover and delivery performance. Weighted calculations exclude rows with nonpositive exposure. Acquisition cost uses explicit acquisition expenses and eligible counts, including expenses from periods with zero acquisitions. Segment rankings account for the true lowest eligible group even when its rank lies outside the displayed limit. Grouped comparisons honor requested averages and preserve fractional-rate precision. Weighted segment exports label ratio values as fractions. [Analyst planner](src/lib/analyst-planner.mjs) · [Semantic profile](src/lib/semantic-profile.mjs) · [Regression tests](tests/final-correctness.node.mjs)

Recommendations cite observed contribution, segment gaps and trend movement. The campaign recommendation cites the observed CTR gap in percentage points and identifies creative and targeting changes to test. Scenario exports label modeled and recorded fields. An **Ask a follow-up** control focuses the composer from the latest response. A Chromium trace caught duplicate startup restores that could send the user back to Overview after a reload. Atlas cancels stale startup requests, and the regression asserts one dataset restore. [AI Analyst](src/components/AnalysisRequest.tsx) · [Scenario Planner](src/components/ScenarioPlanner.tsx)

## Executed verification

| Command | Result |
| --- | --- |
| ``npm run verify`` | Node 22.23.5. **49 Vitest** and **91 core tests** passed. Includes **37 new fixture regressions**. Offline AI **52/52**, mocked provider **11/11**, and analyst acceptance **26/26**. Lint, TypeScript, Vite build and release structure passed. The registry audit returned zero production dependency vulnerabilities |
| ``npm run test:e2e -- --reporter=list`` | **3/3 Chromium workflows passed** against production Vite preview and an isolated production-mode API. Covered retail scope parity, question filters, follow-ups, missing concepts, weighted KPI/segment/CSV/JSON parity, role navigation, scenario assumptions and export, dataset isolation, and a 390 px mobile layout |
| ``npm run package:release -- atlas-public-release-v2.3.0-final.zip`` | Generated the allowlisted source ZIP. Every entry was compared byte-for-byte with the workspace via SHA-256. Required analytical source, tests, documentation and screenshots were present |

The browser checks use synthetic data and include the latest answer, calculation evidence, conversation reload, and composer focus. The provider fallback was tested with mocks and with the optional provider unconfigured in the browser. [Workspace overview](assets/screenshots/01-overview.png) · [AI Analyst](assets/screenshots/06-ask-atlas.png) · [Applied East filter](assets/screenshots/09-scoped-sales.png) · [Weighted CTR](assets/screenshots/08-weighted-ctr.png) · [Scenario planner](assets/screenshots/05-scenario-planner.png) · [Mobile](assets/screenshots/07-analyst-mobile.png)

## Release decision

**Ready for a local portfolio release.** The production build and startup, focused analytical contracts, actual browser workflows, and final source archive passed verification. The archive contains the allowlisted source and synthetic demo material. Local credentials, environment files, databases, private datasets, cached dependencies, old archives and generated build output are excluded.

Natural-language coverage is bounded. Ambiguous data, unsupported ranges, and requests for causal or future results can require clarification. Conversation history is limited to 12 turns per browser tab and signed anchors expire after four hours. General-purpose date-chart granularity remains a separate enhancement. The build reports an existing large-bundle advisory. Docker was unavailable. Live Gemini and hosted deployment remain unverified.

## Run locally

Use Node.js 22.12 or newer and run these commands from a fresh extraction.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev:all
```

Open ``http://localhost:5173`` and register a local demo account.
