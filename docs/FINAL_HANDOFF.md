# Final portfolio handoff — Atlas AI Analytics v1.9.0

This is the final packaging and handoff guide for the supplied v1.9.0 codebase. It consolidates the steps that can be prepared without external credentials or a running browser. It does **not** claim a live deployment or screenshots captured from the running UI.

## What is ready in the archive

- React + TypeScript/Vite UI and Express API, SQLite persistence.
- Data quality, EDA, chart builder, filtering, export, explainable findings, bounded AI, segment intelligence, scenario planner and exploratory two-group comparison.
- Docker Compose deployment baseline with named SQLite volume.
- CI workflow for tests, AI offline evaluation, lint, build, dependency audit and browser tests.
- Synthetic data fixtures and an interview demo guide.

## Local run (Windows PowerShell)

```powershell
npm ci
Copy-Item .env.example .env.local
# Edit .env.local: set a unique SESSION_SECRET; GEMINI_API_KEY is optional for deterministic workflows.
npm run dev:all
```

Open http://localhost:5173, register a disposable account, and upload `examples/atlas-retail-360.csv`.

## Docker Compose

```bash
cp .env.example .env
# Edit .env. Set a long random SESSION_SECRET and APP_ORIGIN.
# Set GEMINI_API_KEY for AI features in this production configuration.
docker compose up --build -d
curl http://localhost:8080/api/health
```

The API's production guard requires a Gemini key, a non-default session secret, and configured application origin. Compose persistence is the `atlas_data` named volume. Do not use real sensitive datasets in a public demo. Place HTTPS termination and access controls in front of any internet-facing deployment.

## Full verification on a machine where install succeeds

```bash
npm ci
npm test
npm run eval:ai:offline
npm run lint
npm run build
npm audit --omit=dev
npx playwright install chromium
npm run test:e2e
npm run check:release
```

Capture terminal output and record date, Node version, and commit hash in the repository's verification log. Do not mark any step as passed unless it actually runs successfully.

## Genuine screenshots

1. Start the app and sign in using a disposable account.
2. Upload the synthetic retail CSV and follow `docs/DEMO_GUIDE.md`.
3. Capture the dashboard, quality review, chart builder, segment contribution, scenario planner, group comparison, Ask Atlas and analyst brief.
4. Save PNGs under `assets/screenshots/` and only then link them from README.
5. Review images for usernames, API keys, browser tabs, personal data and terminal secrets.

The screenshots directory is intentionally not populated with mockups. A real application image requires a successful running browser session.

## Deployment and public evidence

The included Compose setup is a self-hosting baseline, not an automatically deployed URL. Deployment requires the user's hosting account, secrets, persistent storage and HTTPS/domain configuration. After deployment, check `/api/health`, test signup/login, upload, analysis, persistence after restart, export and logout. Record the actual URL and test date; do not publish credentials or the SQLite volume.

## Verification record for this packaging environment

- Core Node tests: **50/50 passed** (direct `node --test` invocation).
- Offline AI evaluation: **42/42 passed**.
- Static release structure checker: **passed** (18 checks).
- `npm ci`: **timed out** in this packaging environment; full dependency-based build/lint/browser test suite and deployment could not be executed here.
- Authentic screenshots and hosted demo: **not provided**, because the app was not successfully launched and deployment requires external credentials/services.
