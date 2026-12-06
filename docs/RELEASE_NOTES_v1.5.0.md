# Atlas AI Analytics v1.5.0

## Product-level change: Analyst Findings & Next Actions

Atlas now derives a set of explainable, deterministic analyst findings from the currently filtered dataset rows and computed analysis context, surfaced directly in the overview dashboard. Findings include category concentration/imbalance, substantial field missingness, robust-median deviation flags, and strong correlations. Each finding contains evidence and a recommended follow-up. Threshold findings are explicitly framed as review heuristics—not errors, causal claims, or business certainty.

The feature does not require an LLM and recalculates as the visible filtered dataset changes. Added Node and Vitest coverage for key rules and neutral/empty states. Existing product capabilities remain included.
