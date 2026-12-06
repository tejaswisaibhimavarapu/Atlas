# Atlas v1.3.4 — Upload progress visibility fix

## Confirmed issue fixed
When an upload began, the handler cleared the current file name and rows. That switched the UI to the empty-state branch, where the upload status/progress UI was not rendered. The app had progress state, but the user could not see it during the initial read/analysis stage. This release renders phase-based status and a progress bar in the empty state while an upload is in progress.

## Verification
- Current full verification is recorded in the root README: 32 Vitest/API tests, 29 Node tests, 42 structured offline AI cases, 2 isolated Playwright workflows, lint, build, and production audit pass.
- `npm run benchmark` performs two warm-ups and five measured iterations for each of 100, 1,000, 5,000, and 10,000 rows.
- Static source inspection confirms the empty state renders upload status while `isUploading` is true.

## Not verified
- Live Gemini evaluation remains unverified and requires `GEMINI_API_KEY`. Browser coverage is isolated and passing, but does not cover every upload and failure scenario.
- Progress is phase-based, not byte-by-byte; synchronous analysis may briefly block repaint on larger datasets.
- Excel import reads the first worksheet only.
