# Atlas AI Analytics — v1.4.1

## Release focus
A verification-oriented follow-up to v1.4.0: a reproducible combined verification command and a lightweight release-structure/configuration check, plus updated release documentation.

## Added
- `npm run verify`: sequentially runs unit/core tests, offline AI evaluation, lint, build, production dependency audit, and the release structure check.
- `npm run check:release`: checks key source/config files exist and checks CI/Compose configuration for required steps and services. It does not prove runtime behavior.

## Verification status for this packaged copy
- Offline AI evaluation: 42/42 passed in the prior v1.4.0 review; not rerun in this package build session.
- JavaScript syntax checks: previously passed for server and analytics core; not rerun here.
- Full `npm ci` could not complete within the available session; npm scripts requiring installed dependencies were not rerun.
- Docker build/runtime, hosted deployment, live Gemini evaluation, and end-to-end browser checks remain unverified in this session.

This release makes verification easier to run; it does not claim verification results that were not observed.
