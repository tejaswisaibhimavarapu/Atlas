# Segment intelligence methodology

The dashboard's Segment Performance & Contribution panel is a deterministic group-by explorer over the active filtered rows.

- **Group key:** selected dimension; blank values become `(Missing)`.
- **Measure:** numeric parsing uses Atlas's shared finite-number parser. Rows with missing or invalid measures are excluded from segment aggregates and counted.
- **Ranking:** segment totals descending, with labels alphabetically as a deterministic tie-break.
- **Per-group statistics:** total, count of valid measure rows, average, minimum and maximum.
- **Contribution:** `segment total / grand total × 100`; cumulative contribution follows the descending ranking. Percentages are suppressed if any group total is negative or the grand total is non-positive, because those conditions make contribution shares misleading.
- **Limit:** top 20 segments by default (maximum 100 via module options); dashboard displays top 20.
- **Export:** CSV quoting and formula-like text prefixing; do not treat exported CSV as a database format.

The panel is descriptive. It does not infer causes, forecast future performance or prescribe business action. It uses the active filtered view and is intended for exploratory analysis.
