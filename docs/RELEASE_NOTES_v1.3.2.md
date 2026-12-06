# Atlas v1.3.2 — Audit Fixes

## Changes
- Upload feedback now includes a visible phase progress bar and the empty-state view also renders upload errors.
- Completeness scores retain two decimal places, preventing small missing-cell counts from displaying as 100% complete.
- Added heuristic temporal consistency checks for common earlier/later event-date pairs such as Order Date → Ship Date. Flags are review signals, not automatic corrections.
- Ask Atlas receives the calculated date-order warnings as part of its context.
- Production startup rejects the documented `.env.example` session-secret placeholder and obvious `replace...` placeholders.
- Added deterministic tests for completeness precision, date-order checks, and placeholder-secret rejection.

## Known limits
- Excel import still reads the first worksheet only.
- Progress is phase-based, not a byte-by-byte parser percentage.
- Full browser upload, dependency-backed tests, lint, build, and live Gemini evaluation remain unverified in this environment because required dependencies could not be installed offline.
