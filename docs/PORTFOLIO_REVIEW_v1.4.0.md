# Portfolio review — v1.4.0

## Improvements in this release
- Reproducible single-host container configuration and persistent data volume.
- Deployment guide that explains environment configuration, health checks, shutdown, persistence, and operational/security limitations.
- Synthetic dataset for consistent screenshots and demos.

## Remaining high-value work
1. Verify Docker builds and a full sign-up/upload/analysis flow locally; capture real screenshots and a demo video.
2. Add broader browser tests for XLSX parsing, filtering edge cases, and server authorization.
3. Complete a deployment threat model and operational controls before accepting real personal data.
4. Evaluate the app on an external hosted environment with TLS, durable backup/restore, monitoring, and appropriate privacy policy.

## Claims boundary
This release does not establish a hosted deployment, production readiness, statistical AI reliability, security certification, real users, or measured performance improvements. Container builds and tests were not run for this release.
