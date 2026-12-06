# Atlas v1.4.2 verification runbook

This release improves the release-structure checker and provides a clearer verification runbook. The checks below require a local environment and must not be described as passing until actually run.

## Requirements

- Node.js 22.12 or later
- npm compatible with Node 22
- Chromium installed through Playwright for browser tests
- Docker Engine/Desktop for container validation (optional for the basic checks)

## Reproducible verification

```bash
npm ci
npm run verify
```

The `verify` command runs the unit/API/core tests, offline AI evaluation, lint, build, production dependency audit, and release structure check.

## Browser end-to-end validation

```bash
npx playwright install chromium
npm run test:e2e
```

The Playwright suite starts a temporary API database and local Vite server. It exercises account flow, data upload, filtering, exports, analytics question answering, saved-dataset persistence, and invalid login/file handling.

## Container validation

1. Copy `.env.example` to `.env` and configure a strong unique session secret and allowed app origin. Gemini is optional for deterministic flows.
2. Run `docker compose build`.
3. Run `docker compose up -d`.
4. Check the application and API health endpoint, then upload a synthetic sample.
5. Restart containers and confirm data persistence in the named volume.
6. Run `docker compose down` when finished. Avoid deleting the volume unless intentionally resetting demo data.

## Release verification record for this editing environment

- `node scripts/evaluate-offline-ai.mjs`: **42/42 passed**.
- `node scripts/check-release-readiness.mjs`: **passed** for the previous 1.4.1 structure-check script before this 1.4.2 update; the updated checker is also rerun as part of packaging.
- `node --check server.mjs`: passed.
- `node --check src/lib/analysis-core.mjs`: passed.
- `npm ci`: attempted but timed out in this environment; full installed-dependency checks therefore remain unverified here.
- Docker: unavailable in this environment (`docker` command not found).
- Full test suite, lint, build, npm audit, Playwright E2E, and container runtime: not confirmed in this environment.

A structural check or offline evaluation is not a security audit, production readiness certification, or proof of successful deployment. Do not use sensitive or real customer data without a separate security, privacy, and operational review.
