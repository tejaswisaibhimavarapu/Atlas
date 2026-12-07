# ATLAS | AI Analytics & Adaptive Workspace

ATLAS turns an uploaded spreadsheet into a workspace for business analysis. It profiles the data, selects appropriate KPI aggregations, and answers questions such as **How can I improve my sales?** with computed findings, comparison charts, and next steps tied to evidence.

## Run the demo
You can try the demo without a Gemini API key.
Use Node.js 22.12 or later. From the project directory:

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev:all
```

On macOS or Linux, use `cp .env.example .env.local`. Open `http://localhost:5173` and register a local demo account. The API listens on port 8787. Changes to `API_PORT` also need to reach the process that starts Vite. Set a strong `SESSION_SECRET` and the exact `APP_ORIGIN` before hosted use. Gemini is optional and only runs when a server key is configured and the user selects the provider checkbox.

## A two-minute walkthrough

1. Upload the [synthetic retail example](examples/atlas-retail-360.csv). The overview shows revenue, profit, aggregate margin, and a time or group comparison. Use **Data Quality** to inspect blank cells, duplicates, and the inferred role of each field.
2. Open **AI Analyst** and ask **What are total sales for East?**, then **And what is the average?**. Check the applied filters and calculation evidence, or export the response. Ask **How can I improve my sales?** for evidence-based recommendations.
3. In **Explore Data**, filter by East. Compare the overview KPI with **What are total sales?** using **Current filtered view**. Switch to **Complete dataset** to see the dataset-wide result.
4. Switch to **Manager**, open **Segment Intelligence**, and view paired profit and margin. In **Scenario Planner**, compare the recorded metrics with the modeled baseline, adjust the assumptions, and export the projections.

[Workspace overview](assets/screenshots/01-overview.png) · [AI Analyst](assets/screenshots/06-ask-atlas.png) · [Weighted CTR](assets/screenshots/08-weighted-ctr.png) · [Scenario comparison](assets/screenshots/05-scenario-planner.png)

## How it works

```mermaid
flowchart LR
  Upload[CSV / XLSX / JSON] --> Worker[React import and analysis worker]
  Worker --> Workspace[Overview and analytical sections]
  Worker --> DB[(Account-owned SQLite datasets)]
  Workspace --> Filters[Shared filter and semantic rules]
  Workspace --> Chat[Dataset-scoped AI Analyst]
  Chat --> API[Express validates ownership, scope and turn context]
  DB --> API
  API --> Planner[Deterministic planner and operation registry]
  Filters --> Planner
  Planner --> Render[Server-calculated answers and evidence]
  Planner --> Provider[Optional Gemini evidence and operation selection]
  Provider --> Planner
  Render --> Chat
```

- **Practical analysis.** The planner combines totals, segment comparisons, monthly trends, profit-margin calculations, associations, anomaly checks, and data quality findings. It asks for clarification when the requested measure or operation is unclear.
- **Semantic defaults.** Additive amounts use sums. Discount rates use an arithmetic mean. Recognized rates with matching numerator and denominator fields use a ratio of sums. Ask for an arithmetic average to inspect the recorded rate values. Entity counts use recognized identifiers. Data Quality exposes confidence and field overrides.
- **Consistent scope.** The API applies question restrictions to ownership-checked saved rows within the selected workspace scope. Answers show the effective filters and row counts. Signed follow-up tokens bind previous restrictions to the account, dataset, and filter settings.
- **Privacy and reliability.** The optional provider sees vetted aggregates and opaque IDs. It can prioritize evidence and select vetted supplemental operations. Questions, raw rows, labels, and conversation history stay local. ATLAS retains up to 12 visible turns in browser session storage.
- **Decision support.** Scenarios use observed revenue and editable assumptions. Recommendations identify follow-up checks or pilots. Correlations describe association, and scenario ranges describe assumptions.

ATLAS uses React, TypeScript, Vite, Recharts, Express, and SQLite. [System architecture](docs/ARCHITECTURE.md) · [API contract](docs/API.md) · [Demo guide](docs/DEMO_GUIDE.md)

## Verify and package

```bash
npm run verify
npx playwright install chromium
npm run test:e2e
npm run package:release -- atlas-public-release-v2.3.0-final.zip
```

`npm run eval:analyst` evaluates realistic questions against deterministic synthetic retail, marketing, and warehouse fixtures. The retail fixture contains 9,994 rows and 21 fields. See the [completion report](PROJECT_COMPLETION_REPORT.md) for actual test results and remaining limits.

For a local container deployment, configure the strong secret and exact browser origin in `.env` and run `docker compose up --build`. See the [Docker guide](docs/DEPLOYMENT_DOCKER.md). This workspace has no declared project license.
