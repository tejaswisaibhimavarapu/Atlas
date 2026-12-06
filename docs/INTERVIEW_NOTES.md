# Interview Notes

## One-line pitch

Atlas is a role-aware AI analytics workspace that turns uploaded business data into evidence-backed decisions, detailed analysis, charts, and practical next steps.

## What this project proves

- Product thinking: one dataset is useful to multiple levels of an organization.
- Frontend engineering: responsive React workspace with multiple user workflows.
- Backend engineering: Express API, sessions, ownership checks, and SQLite persistence.
- AI engineering: Gemini is kept behind a server boundary and receives role-specific evidence context.
- Data engineering: uploaded records are parsed, typed, checked for completeness and numeric conversion issues, and analyzed deterministically.
- Engineering discipline: automated deterministic test suites, AI offline evaluations, browser tests, lint, build, audit, release packaging, and CI are included as project workflows. **Only the Node-core and offline AI checks listed in the v1.7.0 verification record have been confirmed in the current packaging environment.**

## Strong design decision

The model is not the source of truth for basic numbers, and client-supplied summaries are not trusted by the AI endpoint. Atlas calculates measures locally for a responsive dashboard and independently recalculates the evidence on the server from the user-owned saved dataset before asking Gemini to explain it for the selected audience. This reduces hallucination risk and makes the answer easier to audit.

Gemini interprets bounded deterministic evidence; it does not calculate the authoritative numerical results. Exact totals, averages, extrema, trends, correlations, missingness, and outlier counts come from the deterministic analysis engine. The keyless offline evaluator tests that engine independently. Live Gemini evaluation is a separate, optional API-dependent check and was not run without an API key.

## Tradeoffs to explain

- Browser parsing keeps the demo responsive and avoids uploading raw files unnecessarily, but a hosted product should use isolated workers or backend processing.
- SQLite is simple and reliable for local development, but a multi-tenant deployment needs managed database and object storage.
- Demo registration is intentionally lightweight; production authentication would add email verification, password reset, MFA, and workspace permissions.
- XLSX ingestion currently imports only the first worksheet.
- Sensitive-column protection is primarily based on column names and is not comprehensive value-level PII detection.
- CSV and JSON export are implemented; PDF report generation is not implemented.


## Data-quality and relationship checks

Atlas now adds three deterministic audit signals to the report and Ask Atlas context:

1. **Exact duplicate rows:** canonicalizes field order and counts repeated full records. It does not claim to detect duplicate orders/customers by business key.
2. **Potential numeric outliers:** applies the 1.5×IQR rule and reports review fences and a bounded set of observed outlier values. A statistical outlier may be legitimate.
3. **Pearson correlations:** calculates pairwise correlation on rows with both numeric values, skips pairs with insufficient data or zero variance, and reports paired sample counts. Correlation is not causation.

The AI receives these computed results from the server-side analysis context; it is instructed to treat them as review signals rather than confirmed defects. The user interface also displays them, and the JSON report exports them. Numeric/date/categorical overrides are explicit user choices for the active view, with per-field parse rates. Business-key duplicate checks use user-selected columns and do not expose raw key examples to Gemini.


## Statistical profile

Atlas reports mean, median, interpolated Q1/Q3, population standard deviation, min/max, and valid sample count for each numeric measure. Statistics exclude blanks and values that fail numeric parsing. The reported standard deviation is population SD (divide by n), not sample SD (divide by n−1). Quartiles use linear interpolation. These are descriptive statistics, not inference or causal evidence.


## Segment contribution feature (v1.7.0)

The Segment Performance & Contribution Explorer performs a deterministic group-by analysis on the active filtered rows. It reports group totals, valid counts, averages, extrema, ranks and (only when mathematically interpretable) contribution/cumulative percentages. I would explain why Pareto shares are disabled for negative group totals, and describe the CSV formula-injection mitigation and its limits. It is a descriptive tool, not causal attribution or forecasting.
