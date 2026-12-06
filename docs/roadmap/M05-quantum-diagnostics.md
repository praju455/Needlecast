# M05 · Quantum diagnostics

**Status** · Complete. The ULB kernel sweep and ideal circuit exports are verified.

## Objective

Measure kernel and circuit behavior.

## Why it matters

Diagnostics explain whether the encoded circuit gives usable discrimination within a reasonable budget.

## Prerequisites and dependencies

[M04](M04-qsvm-core.md)

## Detailed task checklist

1. **S** · `ml/src/needlecast_ml/quantum/diagnostics.py` · Summarize concentration and alignment across widths and bandwidths.
2. **M** · [Quantum diagnostics schema](../../ml/artifacts/schemas/quantum-diagnostics.json) · Export circuit SVGs with raw and transpiled depth and gate counts.
3. **S** · `ml/experiments/qsvm` · Compare against tuned RBF and random Fourier features on the same rows.

## Deliverables

- Concentration series, class-sorted heatmaps, alignment and circuit statistics.
- Matched classical kernel report.

### ULB diagnostics results

The sweep reused the five training-fitted M03 PCA folds and a fixed, balanced sample of 114 ULB validation rows. Each matrix orders genuine rows first, then fraud rows, with ascending source row IDs within each block. The 120 runs cover the angle, ZZ-style, and IQP-style maps at widths 4, 6, 8, and 10 and bandwidths 0.5 and 1.0. Concentration is summarized by off-diagonal means, population variances, and 5th and 95th percentiles. Centered label alignment is the normalized inner product of the centered kernel and centered binary label Gram matrix.

The seed-42 heatmaps use a single color scale from −1.1 to 1.1 so the raw random Fourier feature dot products and exact kernels share the same visual scale. The report links the sample row IDs, their class labels, and the matrices. The matched kernel diagnostics reuse the tuned M04 settings and held-out results.

| Matched kernel | Mean off-diagonal variance | Mean centered label alignment | M04 held-out average precision |
| --- | ---: | ---: | ---: |
| Supervised QSVM | 0.00845 | 0.3791 | 0.7365 |
| RBF-SVM | 0.02741 | 0.4160 | 0.7146 |
| Random Fourier features | 0.00883 | 0.3963 | 0.6950 |

Centered alignment declined from width 4 to width 10 for all six map and bandwidth combinations. The tuned RBF kernel had the highest alignment on this balanced sample, while the QSVM led the M04 held-out average precision comparison. At seed 42 the raw angle and ZZ heatmaps are similar, even though their compiled overlap circuits have very different costs.

The table reports eight-qubit overlap circuits at the best seed-42 tuning bandwidth for each family (0.5). Each applies the first row's encoding followed by the inverse of the second row's encoding. IBM Qiskit 2.2.3 targets a synthetic bidirectional line using the `rz`, `sx`, `x`, and `cx` basis, identity initial layout, optimization level 1, and transpiler seed 42. Both raw and compiled all-zero probabilities matched the NumPy fidelity to within $10^{-12}$. [IBM Quantum transpilation configuration](https://quantum.cloud.ibm.com/docs/en/qiskit/defaults-and-configuration-options)

| Map | Raw depth | Transpiled depth | Raw gates | Transpiled gates | Transpiled two-qubit gates |
| --- | ---: | ---: | ---: | ---: | ---: |
| Angle | 2 | 4 | 16 | 32 | 0 |
| ZZ-style | 18 | 45 | 46 | 87 | 26 |
| IQP-style | 50 | 386 | 176 | 766 | 559 |

The ideal results describe these fitted data transforms and this compilation target. Circuit depth and gate counts are compiler outputs. Hardware timing, noise, and finite shots require separate evaluation.

```bash
.venv/bin/python -m pip install -r ml/requirements/diagnostics.txt
PYTHONPATH=.:ml/src .venv/bin/python -m needlecast_ml.cli run-diagnostics datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --features artifacts/m03-ulb-fitted-features-v1.json \
  --kernels artifacts/m04-ulb-kernels-v1/report.json \
  --output artifacts/m05-ulb-diagnostics-v1
```

## Acceptance criteria

- Matrix order and labels agree.
- Heatmaps use a documented common scale.
- Transpiler options and backend are reported.

## Test plan

Recompute a toy alignment example and verify circuit metadata with each SVG export.

## Risks and mitigations

Heatmaps can imply structure from sorting or scale. Record sample IDs, sort rules, and the color scale.

## Exit checklist

- [x] Check matrix alignment.
- [x] Validate circuit references.
- [x] Keep negative findings in the report.

## Related docs

- [Design reference](../experiment-protocol.md)
- [Quality gates](quality-gates.md)
- [Dependency map](dependency-map.md)
