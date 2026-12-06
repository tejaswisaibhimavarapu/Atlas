# Public release procedure

The working directory may contain a local SQLite database, backups, WAL/SHM files, dependencies, build output, uploads, and environment files. These are intentionally excluded from version control and must not be copied into a public release.

## Clean release archive

From the project directory:

```powershell
npm ci
npm test
npm run lint
npm run build
npm run eval:ai:offline
npm run benchmark
npm run test:e2e
npm audit --omit=dev
npm run package:release
```

The GitHub Actions workflow also runs `npm run eval:ai:offline` and `npm audit --omit=dev`; neither requires Gemini credentials. Do not claim the workflow passed until GitHub reports a successful run.

Create the archive from tracked source files only. If Git is available, use `git archive` from a clean commit. Otherwise, copy the project while excluding:

- `node_modules/`, `dist/`, `data/`, `uploads/`, `tmp/`, and `temp/`
- `*.db`, `*.sqlite`, `*.db-*`, `*.sqlite-*`, `*.bak`, and `*.tmp`
- `.env`, `.env.*`, credentials, API keys, and local editor files

Keep `.env.example`; replace every example secret with a clearly non-secret placeholder. A fresh user should follow the setup instructions in [README.md](../README.md), create `.env.local`, and use a new local database.

Do not delete or reset an existing local database or backup merely to create a release archive.

Install the Playwright-managed browser runtime before running browser tests:

```powershell
npx playwright install chromium
```

The E2E harness uses a temporary database selected by `ATLAS_DB_PATH`; it does not open or reset `data/atlas.db`. If a managed browser is unavailable, set `PLAYWRIGHT_BROWSER_PATH` to an installed Chromium/Chrome executable. PDF reports are not part of this release; do not describe JSON export as PDF support.

Run `npm run package:release` to create `atlas-public-release.zip`. The script creates a deterministic source ZIP from the project directory, includes `.github/workflows/ci.yml`, and excludes dependencies, build output, databases, backups, secrets, uploads, editor files, test artifacts, Playwright traces, screenshots, and all prior release ZIPs. It fails if a forbidden entry or nested ZIP would be included. Inspect the archive before publishing:

```powershell
tar -tf atlas-public-release.zip
```

On systems without `tar`, open the ZIP with the platform archive tool and confirm that it contains `package.json`, `package-lock.json`, `src/`, `tests/`, `scripts/`, `docs/`, and `.env.example`, but not `node_modules/`, `dist/`, `data/`, `.env`, or database files.
