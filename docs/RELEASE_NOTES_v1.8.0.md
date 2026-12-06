# Atlas AI Analytics v1.8.0 — Segment intelligence hardening

## Product changes
- Segment analysis now supports ranking by total, average, or row count.
- User can select 10, 20, 50, or 100 visible groups.
- Panel reports visible and total group counts.
- Methodology text clarifies that contribution share uses all groups, while cumulative share is computed only over the visible ranked groups.
- CSV export distinguishes text labels from numeric fields: formula-like text labels are neutralized, while numeric values (including negatives) remain numeric.

## Tests added
- Ranking by average and row count.
- CSV numeric preservation and formula-like text-label neutralization.

## Verification performed in packaging environment
- Node 22.16.0.
- Core suite: 46/46 passed.
- Offline AI evaluation: 42/42 passed.
- Release structure checker: passed.

## Not verified
- `npm ci` timed out in this environment.
- Full build, full Vitest, lint, npm audit, Playwright, Docker runtime, and deployment were not verified.
