# Atlas AI Analytics v1.9.0

## Added
- Two-group exploratory statistical comparison panel integrated into the filtered dashboard.
- Group means and medians, standard deviations, valid observation counts, mean difference, Welch t statistic/approximate degrees of freedom, and deterministic bootstrap percentile interval.
- Deterministic seed and bounded resampling count to improve reproducibility and guard runtime.
- Tests for reproducibility, minimum sample handling, invalid values, missing labels, and resample bounds.
- Documentation for statistical interpretation and limitations.

## Verification status
- Core Node test suite: 50 tests passed in the packaging environment.
- Offline AI evaluation: 42/42 passed.
- Release structure check: passed, though the checker retains the previous version's static checks and may not yet recognize this addition.
- Full TypeScript/Vite build, full Vitest, lint, browser E2E, Docker and deployment were not verified in this packaging pass.
