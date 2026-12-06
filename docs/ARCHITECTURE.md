# ATLAS architecture

The React workspace parses CSV, JSON, and Excel files and computes initial EDA in a Web Worker. Express owns authentication, dataset storage in SQLite, request validation, and the optional Gemini transport. The sidebar separates overview, AI Analyst, data quality, exploration, visualization, statistics, segments, scenarios, and exports.

## Analytical request flow

1. The UI sends a question, saved dataset ID, persona, and a validated-scope description. It can include the prior turn's signed context token.
2. Express checks account ownership and request limits, parses the saved dataset, shares the browser's filter and semantic functions, and derives the selected rows. A small, time-limited cache reuses computed business profiles.
3. The local planner builds a bounded operation list from intent, semantic fields, and verified context. The registry computes aggregates, comparisons, trends, associations, quality checks, and outliers. Each visible recommendation points to the calculation that motivated it.
4. With opt-in and a configured key, Gemini can return allowlisted IDs for evidence and vetted supplemental computations. ATLAS validates every ID and runs the operations locally. A malformed response, exception, or timeout leaves the local findings available.
5. The response carries its origin, scope, findings, evidence, and a short-lived signed follow-up token. The tab retains up to 12 turns for that account and dataset. The provider receives neither the transcript nor raw records.

## Main modules

- `src/lib/analysis-core.mjs` and `src/lib/semantic-profile.mjs` implement shared EDA, field roles, grouping defaults, additive measures, and paired rates.
- `src/lib/analytics-scope.mjs` validates and applies text search, categorical filters, inclusive numeric bounds, and date ranges.
- `src/lib/analyst-planner.mjs` plans and executes analytical operations. `src/lib/grounded-brief.mjs` and `src/lib/gemini-ranker.mjs` implement the provider boundary.
- `src/components/AnalysisRequest.tsx` owns the visible conversation. `src/components/WorkspaceOverview.tsx` and reused analytical panels render scoped results.
- `src/lib/scenario-planner.mjs` applies transparent arithmetic to user inputs. It does not estimate outcome probabilities.

SQLite data and browser conversation storage are local to the client installation. Heuristic field classification can require an override. Associations, observed group differences, and bootstrap intervals do not establish causes.
