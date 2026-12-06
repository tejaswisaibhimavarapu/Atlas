# Verify Atlas v1.4.1 locally

Use Node.js 22.12+ and npm. Docker is optional for the checks below.

```bash
npm ci
npm run verify
```

`verify` runs tests, deterministic offline AI evaluation, lint, TypeScript/Vite build, production dependency audit, and a lightweight release structure/config check.

For the browser workflow, install Chromium for Playwright and run:

```bash
npx playwright install chromium
npm run test:e2e
```

For Docker deployment, review `docs/DEPLOYMENT_DOCKER.md`, create a `.env` file with a strong session secret and a Gemini API key, and then run:

```bash
docker compose build
docker compose up -d
```

A green local check is not a security certification or production-readiness guarantee. Test backups, restore, HTTPS, monitoring, privacy obligations, and abuse controls before real users or sensitive data.
