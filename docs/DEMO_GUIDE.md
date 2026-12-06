# ATLAS portfolio demo

1. Install dependencies with `npm ci`, copy `.env.example` to `.env.local`, and run `npm run dev:all`. Open `http://localhost:5173` and register a disposable account.
2. Upload [the synthetic retail example](../examples/atlas-retail-360.csv). Show the KPI aggregation labels, the observed trend, and **Data Quality**. Point out the difference between completeness and formal data validation.
3. In **AI Analyst**, ask **How can I improve my sales?**. Ask which region contributes the most, then why it performs better. Inspect the group chart, supporting values, and calculation method. Use the origin label to explain which parts ran locally.
4. Filter a region in **Explore Data**. Show the same metric in **Overview** and **AI Analyst**, then change the conversation scope to the complete dataset.
5. In **Scenario Planner**, load the growth versus efficiency example and change investment. Identify the observed baseline and assumed case inputs. Export the comparison.

## Reproduce the screenshots

```powershell
npm run build
npx playwright install chromium
$env:ATLAS_E2E_PREVIEW = '1'
$env:ATLAS_CAPTURE_PRODUCT = '1'
npm run test:e2e -- product.spec.ts
```

The browser journey generates its own synthetic retail, campaign, and warehouse fixtures and uses a disposable database. It captures the overview, AI Analyst, scenario planner, and a mobile viewport. The generators are in `tests/fixtures/analyst-fixtures.mjs`.
