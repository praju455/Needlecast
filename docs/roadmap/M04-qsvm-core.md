# M04 · QSVM core

**Status** · Complete. Five matched ULB folds and ten fitted quantum SVM assets are verified.

## Objective

Train matched and one-class kernel comparisons.

## Why it matters

Stable training-kernel column order and bounded scoring are essential to evaluate the second opinion.

## Prerequisites and dependencies

[M02](M02-classical-baselines.md), [M03](M03-feature-reduction.md)

## Detailed task checklist

1. **M** · `ml/src/needlecast_ml/quantum/feature_maps.py` · Implement angle, ZZ-style and IQP-style feature maps using exact NumPy statevectors.
2. **M** · `ml/src/needlecast_ml/quantum/kernels.py` · Batch statevectors and overlaps, cache fitted states, and record a complete feature-map fingerprint.
3. **M** · `ml/src/needlecast_ml/quantum/qsvm.py` · Fit supervised precomputed SVC and an optional one-class variant. Tune bandwidth on validation.

## Deliverables

- Versioned quantum kernels, fitted SVM assets, cache fingerprints and reference IDs.

### Matched ULB kernel comparison

The runner reused each M03 fold's 2,000 ordered training rows and eight PCA angles. It compared an `RY` product map, a ZZ-style map with nearest-neighbor interactions, and an IQP-style map with all-pair interactions across an intermediate Hadamard layer. All maps ran on a CPU through exact statevector simulation.

Candidate selection used average precision on a deterministic validation subset of 4,153 rows, including all 57 validation frauds. The supervised QSVM tried each map at bandwidth 0.5 or 1 and `C` of 1 or 10. RBF-SVM and random Fourier features each tried four settings, using gamma of 0.125 or 0.5 and `C` of 1 or 10. The supervised QSVM selected the angle map on all five seeds. The one-class run reused each winning map and fitted only the presumed genuine training rows.

Thresholds were selected on the full validation set at a 0.1% false-positive cap. The table reports means across the five folds on the same 56,962 held-out transactions, including 75 frauds. The last column gives the best achievable recall under a 0.1% cap from each test ROC curve. It is a descriptive comparison of ranking at a common cap.

| Kernel model | Average precision | Recall at frozen threshold | Actual FPR | Test ROC recall at ≤0.1% FPR |
| --- | ---: | ---: | ---: | ---: |
| Supervised QSVM | 0.7365 | 73.07% | 0.0591% | 75.20% |
| RBF-SVM | 0.7146 | 70.40% | 0.0686% | 73.07% |
| Random Fourier features | 0.6950 | 68.00% | 0.0594% | 69.87% |
| One-class QSVM | 0.0241 | 0.00% | 0.0000% | 0.00% |

The selected angle kernel is exactly a product of squared cosines of half the bandwidth-scaled angle differences. The measured comparison therefore supports testing that kernel as a second opinion. It establishes no quantum computational advantage or improvement over full-data XGBoost. The standalone QSVM caught about two more of the 75 frauds than RBF-SVM at the frozen operating points, which had different achieved false-positive rates.

The full sweep processes query blocks of at most 256 rows, and its largest training Gram matrix is 2,000 by 2,000 float64 entries, about 31 MiB. A two-thread CPU repeat with the fitted-state cache took 28.5 seconds at 784.3 MiB peak process memory. These are offline sweep measurements. Saved inference assets preserve ordered support rows, support states, coefficients, map fingerprints, and transform IDs. Reloaded scores matched the in-memory models, and the repeated run reproduced all ten assets and metrics byte for byte.

```bash
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2
PYTHONPATH=.:ml/src .venv/bin/python -m needlecast_ml.cli run-qsvm datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --features artifacts/m03-ulb-fitted-features-v1.json \
  --cache-dir artifacts/m04-state-cache --output artifacts/m04-ulb-kernels-v1
```

## Acceptance criteria

- The ideal training kernel is finite, symmetric and near-unit diagonal.
- Serving preserves the fitted query-to-training column order.
- Optional simulator imports stay out of the base test path.

## Test plan

Compare exact overlap with an analytic small circuit and verify training/inference parity after persisting the reference set.

## Risks and mitigations

Kernel caching can mix incompatible transforms or simulator settings. Key caches by complete configuration and ordered input fingerprints.

## Exit checklist

- [x] Check ideal kernel invariants.
- [x] Record CPU/memory budget.
- [x] Repeat matched validation and verify fitted asset parity.

## Related docs

- [Design reference](../data-and-models.md)
- [Quality gates](quality-gates.md)
- [Dependency map](dependency-map.md)
