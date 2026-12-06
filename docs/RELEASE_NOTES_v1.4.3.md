# Atlas AI Analytics v1.4.3

## Product improvement
- Added an exportable, deterministic Markdown analyst brief with descriptive numeric summaries, quality review flags, grouped comparisons, temporal summaries when available, and cautious next-step suggestions.
- Analyst brief content is generated from Atlas's computed context, not fabricated by an LLM.

## Release hygiene
- Added a complete `.env.example` for configuration discovery.
- Reworked the release-structure checker to test paths and actual project wiring and explicitly state that structural checks are not runtime verification.
- Added node tests for analyst-brief generation and error handling.

## Verification status
See `docs/VERIFY_v1.4.3.md` for the checks run in this packaging environment. Build, Docker, E2E and dependency-audit results are only reported as passed if executed successfully.
