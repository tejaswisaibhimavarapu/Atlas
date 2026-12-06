# v1.4.0 — deployment baseline and portfolio reproducibility

- Added a Docker Compose single-host deployment baseline: separate static web and API containers, Nginx API proxy, and persistent SQLite volume.
- Added `.dockerignore` and dedicated container build files.
- Added deployment configuration, secrets setup, health verification, persistence guidance, and limitations documentation.
- Added a synthetic sales dataset for repeatable portfolio demonstrations.
- Updated README setup and deployment pointers.

## Verification caveat
This archive includes these configuration/documentation improvements, but Docker builds and container runtime tests were not run in the packaging environment. Follow the deployment guide and verify the stack locally before claiming deployment experience.
