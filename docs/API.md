# Atlas API

The API is served by `server.mjs` and is proxied by Vite at `/api`.

All private endpoints require the `atlas_session` HttpOnly cookie. Dataset routes enforce ownership using the authenticated user ID.

## Public endpoint

- `GET /api/health` — returns service status and whether Gemini is configured.

## Authentication

- `POST /api/auth/register` — body: `{ username, password }`
- `POST /api/auth/login` — body: `{ username, password }`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `DELETE /api/auth/account`

## Datasets

- `GET /api/datasets` — list owned datasets
- `GET /api/datasets/latest` — open the newest owned dataset
- `GET /api/datasets/:id` — open an owned dataset
- `POST /api/datasets` — save `{ fileName, fileType, rows, typeOverrides }`
- `PATCH /api/datasets/:id/preferences` — persist validated field-type overrides
- `DELETE /api/datasets/:id` — delete an owned dataset

## Analysis and activity

- `GET /api/activity` — list the authenticated user's activity
- `POST /api/activity` — record an upload or question activity item
- `POST /api/ask` accepts `{ question, role, datasetId, scope?, conversationToken?, reportMode?, depth?, useGemini?, typeOverrides?, semanticOverrides?, keyColumns? }`. Scope is either `{ mode: 'complete' }` or `{ mode: 'filtered', search?, category?, number?, date? }`. Category takes `{ column, value }`, number takes `{ column, min, max }`, and date takes `{ column, from, to }` with UTC day bounds. An omitted scope selects the complete saved dataset.

The response includes `kind`, `origin`, `answer`, `source`, `evidence`, and applicable `findings`, `operations`, and `conversationToken`. Clarification and empty-scope responses explain what is missing. Send a returned token for follow-ups in the same scope. Tokens only preserve a server-verified analytical anchor and expire after four hours.

Gemini receives allowlisted IDs and counts or aggregates. The API checks that IDs belong to that request. A provider may prioritize evidence and choose bounded companion operations, which the server computes. Provider failure preserves the deterministic response.

Invalid requests return 400, unavailable ownership-scoped IDs 404, oversized requests 413, and rate limiting 429. The 8 MB request limit, 7.5 MB saved JSON limit and two-million-cell Ask limit bound analytics.
