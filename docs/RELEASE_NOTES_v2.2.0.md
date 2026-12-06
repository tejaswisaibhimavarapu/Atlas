# Atlas AI Analytics v2.2.0 — Adaptive reports and layout remediation

## Adaptive report workflow
- Added an Analysis Center with role-specific report presets and Quick/Standard/Deep depth selection.
- The report request sends role, depth, and report-mode separately to the server.
- Report mode bypasses deterministic one-line/short-answer routing and uses bounded Gemini context with distinct role/depth contracts.
- Executive contracts prioritize business problems, improvement opportunities, strategies and decisions while excluding technical tables and methodology unless decision-relevant.
- Manager contracts prioritize operational comparisons, exceptions, actions and tracking measures.
- Analyst contracts prioritize reproducible evidence, quality, distributions, trends, statistics and caveats.
- Employee contracts prioritize work-relevant information and practical actions; where the dataset cannot identify individual scope, the report must state that limitation rather than pretend personalization.
- Output token budgets vary with audience/depth. Prompt word targets are not guaranteed hard truncation.

## UX
- Added report shortcut cards and a free-form question/report input near the top of the dataset workspace.
- Removed the duplicate bottom Ask panel from the main workspace.
- Responsive greeting/upload row and report center styling: flexible wrapping, no fixed-height greeting, and responsive controls.

## Verification status
- Node server syntax check passed.
- Core Node test suite: 50/50 passed.
- Offline AI evaluation: 42/42 passed.
- Release structure checker passed.
- Full npm install/build, browser E2E/visual testing, and live Gemini report validation were not completed in this environment.
