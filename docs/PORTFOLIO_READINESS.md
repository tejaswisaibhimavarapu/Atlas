# Atlas — Portfolio Readiness Checklist

Use this checklist before publishing the repository or adding Atlas to a resume. A checked box should mean you personally completed and verified the item.

## 1. Local setup and reproducibility

- [ ] Install the supported Node.js version (22.12+).
- [ ] Run `npm ci` from a clean checkout.
- [ ] Create `.env.local` from `.env.example`.
- [ ] Set a unique random `SESSION_SECRET`; never reuse a real account password.
- [ ] Start the app with `npm run dev:all`.
- [ ] Register, sign in, sign out, and sign in again.
- [ ] Upload the synthetic example dataset and reopen it from Dataset Library.

## 2. Quality gates

- [ ] `npm test` passes.
- [ ] `npm run eval:ai:offline` passes all 42 cases.
- [ ] `npm run lint` passes.
- [ ] `npm run build` passes.
- [ ] `npm run test:e2e` passes after installing Playwright Chromium.
- [ ] `npm audit --omit=dev` has been reviewed; document any accepted advisory rather than hiding it.
- [ ] If you run `npm run eval:ai`, record that it uses Gemini API quota and retain the real output.

## 3. Demo evidence

Capture screenshots from the actual local build; do not use mockups as proof of working features.

- [ ] Empty / upload state.
- [ ] Dashboard after uploading the synthetic fixture.
- [ ] Data quality / audit panel.
- [ ] Filtered dashboard state.
- [ ] Chart Builder with a meaningful chart.
- [ ] Ask Atlas deterministic numeric answer.
- [ ] Ask Atlas Gemini interpretation (only if configured and actually tested).
- [ ] Dataset Library and export flow.

Place final screenshots in `docs/screenshots/` and update `docs/screenshots/README.md` with the real filenames. Redact usernames, tokens, local paths, and any non-synthetic data.

## 4. GitHub hygiene

- [ ] Keep `node_modules/`, `dist/`, local database files, `.env.local`, logs, and generated archives out of Git.
- [ ] Confirm `.env.example` contains placeholders only.
- [ ] Keep the synthetic demo CSV and tests in the repository.
- [ ] Add a repository description and relevant topics (for example: `data-analytics`, `react`, `typescript`, `gemini`, `data-quality`).
- [ ] Add screenshots to the README only after capturing them from the real app.
- [ ] Check the Actions tab after pushing and fix failed CI jobs.
- [ ] Add a short demo video only after recording the real application.

## 5. Interview preparation

Be ready to explain, with examples from the code:

1. Why numeric calculations are deterministic and why Gemini is not the source of truth.
2. How the browser and server share `src/lib/analysis-core.mjs`.
3. How the API checks dataset ownership before rebuilding evidence.
4. How password hashes and revocable HttpOnly sessions work at a high level.
5. The difference between exact duplicate rows and selected business-key duplicates.
6. What IQR outliers and Pearson correlations mean—and what they do not mean.
7. Why completeness is not the same as correctness.
8. What would need to change before deploying this for multiple organizations.

## 6. Claims to avoid unless you have evidence

- Do not claim the project is production-ready or enterprise-secure.
- Do not claim a percentage improvement in speed, accuracy, or productivity without a measured baseline and repeatable experiment.
- Do not claim live Gemini evaluation passed unless it was run with a valid key.
- Do not claim a public deployment, active users, or customer impact unless those things exist.
- Do not describe name-based sensitive-column checks as complete PII detection.

## Recommended next technical iteration

Prioritize reliability and evidence before adding more AI features:

1. Add broader XLSX tests for multiple sheets, blank headers, duplicate headers, formulas, and malformed workbooks.
2. Add security tests for session expiry, cookie attributes in production, account deletion, and rate-limit behavior.
3. Add value-level PII detection with clear user consent and false-positive handling before any real-data workflow.
4. Move large-file parsing and analysis into a worker with measurable responsiveness tests.
5. Add a deployment guide and managed database/object storage only when you are ready to maintain a hosted service.
