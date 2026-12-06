# Docker deployment (single-host portfolio deployment)

This is a reproducible container deployment baseline, not a hardened multi-tenant production system. It runs a static web container (Nginx) and an API container, with SQLite persisted in a named volume.

## Prerequisites
- Docker Engine and Docker Compose plugin
- Optional Gemini API key for aggregate evidence ranking
- A domain or host address where the web container will be reached (HTTPS should be terminated by a trusted reverse proxy in front of this stack)

## Configure
1. Copy `.env.example` to `.env` (the `.env` file is ignored by Git).
2. Leave `GEMINI_API_KEY` blank for local analysis and reporting. Set it for optional Gemini ranking.
3. Generate a unique session secret, for example `openssl rand -hex 32`, and set `SESSION_SECRET`.
4. Set `APP_ORIGIN` to the browser-facing origin, including scheme and port, e.g. `https://atlas.example.com`.
5. Optionally set `WEB_PORT` (defaults to 8080) and `GEMINI_MODEL`.

## Start and verify
```bash
docker compose up --build -d
curl http://localhost:8080/api/health
```
Open `http://localhost:8080`. The API health endpoint reports service status and whether Gemini is configured; it does not expose the key. Review container logs with `docker compose logs --tail=100`.

## Persistence and shutdown
The SQLite database is stored in the `atlas_data` Docker volume. `docker compose down` retains it. `docker compose down -v` deletes the persistent volume and user data—use only when intentionally resetting the app. Back up the volume before upgrades.

## Security and limitations
- Put HTTPS in front of the app before using it with real accounts or data. The app's production cookie is Secure; plain HTTP deployments may not allow sign-in cookies to persist correctly.
- Restrict public access, configure backups, monitor logs, and review retention before accepting personal data.
- This single-host setup uses SQLite and in-memory rate limiting; it is not horizontally scalable. Rate limits are per process and can reset on restart.
- Use synthetic datasets for portfolio demonstrations. PII masking is heuristic and is not a guarantee of de-identification.
- Do not commit `.env`, secrets, database files, or backups.
- Container base-image updates and dependency advisories should be reviewed regularly.
