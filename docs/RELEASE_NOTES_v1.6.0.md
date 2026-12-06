# Atlas AI Analytics v1.6.0 — Business impact scenario planner

## Product change
Adds an interactive, deterministic what-if scenario planner to the overview workspace. Users select a numeric measure, assume a percentage change, enter an optional investment/cost, and inspect baseline, uplift, projected total, net impact, and ROI (ROI is withheld when cost is zero). A sensitivity table covers -10%, -5%, 0%, 5%, 10%, 15%, and 20% and exports as CSV.

The calculation applies a uniform hypothetical percentage to the sum of valid values in the active filtered view. It is not a forecast, causal estimate, or promise of realized outcomes; its assumptions and limitations are shown in the UI.

## Verification in packaging environment
- 38 Node tests passed, including three scenario calculation tests.
- 42/42 offline AI evaluation cases passed.
- Release structure checker passed after extending it for scenario planner wiring.
- JavaScript syntax checks for the new module passed.
- `npm ci` timed out in the environment. Consequently full TypeScript/Vite build, full Vitest, lint, npm audit, Playwright, Docker, and runtime checks are not claimed as verified.
