# Atlas AI Analytics v2.3.0 — Adaptive Workspace

## Changes
- Workspace content is now role-gated: technical filtering and the full audit are reserved for Analyst/Manager (full audit and correlation heatmap for Analyst).
- Segment exploration is available to Manager and Analyst; group comparison is Analyst-only; scenario planner is available to Manager and Analyst.
- Employee view is intentionally simplified with a practical-focus panel and hides generic findings/dashboard charts.
- Executive view is simplified: dashboard chart panels are hidden and findings are capped at three; leadership-priority framing is surfaced.
- Greeting subtitle, upload-status and dataset strip spacing no longer use negative margins that can collide. Responsive wrapping remains enabled.

## Verification
- 50/50 core Node tests passed.
- 42/42 offline AI evaluation cases passed.
- Release structure checks passed before version bump; version fields are synchronized.
- TSX syntax transpilation via installed TypeScript passed.
- Full dependency installation timed out; frontend build, runtime and browser verification remain unverified.
