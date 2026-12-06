# Two-group exploratory comparison

Atlas v1.9.0 adds an integrated comparison of two selected category levels for one numeric measure in the active filtered dataset.

- Uses the shared numeric parser and excludes blank/invalid values.
- Requires at least three valid observations in each group.
- Reports group sample counts, means, medians, standard deviations, the mean difference (A − B), a Welch t statistic and approximate degrees of freedom.
- Computes a deterministic percentile bootstrap interval for the mean difference, using within-group resampling with a fixed seed and 2,000 resamples by default (bounded to 500–10,000).
- Group labels are normalized for blank values and the result is recomputed from filtered rows.

## Interpretation limits

This is an exploratory descriptive comparison, not an experiment. It does not account for confounding, dependence, multiple comparisons, sample-selection bias, measurement error, or nonrepresentative samples. The bootstrap interval is not a guarantee of coverage and may be unreliable for small or heavily skewed samples. Atlas does not make a causal or binary statistical-significance claim from this view. Users should assess study design and assumptions before drawing conclusions.

## Reproducibility

The implementation is `src/lib/group-comparison.mjs`. Core tests are in `src/lib/group-comparison.node.mjs`. Bootstrap reproducibility is supported by the fixed seed. The display is based on the active filtered data and is not a separate model or forecast.
