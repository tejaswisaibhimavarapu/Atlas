# Atlas — 5-minute recruiter / interviewer walkthrough

## 30 seconds — problem
Analysts often need to inspect a raw dataset, identify data quality issues, explore segments, form evidence-backed findings and communicate a decision without treating a language model as the numerical source of truth.

## 60 seconds — workflow
Import CSV/JSON/XLSX, inspect the audit, set field overrides if necessary, filter the dataset, build charts, review deterministic findings and export a concise analyst brief.

## 60 seconds — segment analysis
Choose a dimension and measure, rank by total/average/count, compare ranges and row counts, and inspect contribution. Explain that cumulative share applies to the visible ranked groups; contribution uses the overall segment total. Explain why Pareto percentages are suppressed for negative group totals or invalid denominator conditions.

## 60 seconds — scenario planner
Show a user-entered uplift/decline assumption and investment. Explain the arithmetic and sensitivity range, and explicitly state it is hypothetical scenario arithmetic, not a forecast or causal estimate.

## 60 seconds — AI boundary
Show a supported question and a deliberately unsupported causal question. Deterministic calculations provide the evidence; the AI layer is bounded/optional and the evaluation suite tests both answers and abstentions.

## 30 seconds — trade-offs
Discuss CSV/XLSX ingestion, browser-side analysis workers, server-side evidence recomputation, SQLite, ownership/session boundaries, and the remaining security/runtime verification work.

## Honest claims to avoid
Do not claim live deployment, production security, real customer adoption, measured business ROI, forecasting or causal modeling unless independently evidenced.
