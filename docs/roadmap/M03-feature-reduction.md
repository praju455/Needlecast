# M03 · Feature reduction

**Status** · Complete. The matched ULB sweep selected PCA with eight output angles.

## Objective

Freeze an ordered, versioned angle transform.

## Why it matters

Train-only reduction keeps the quantum comparisons manageable and serving reproducible.

## Prerequisites and dependencies

[M01 frozen ULB splits](M01-data-layer.md) and the [M02 matched training folds](M02-classical-baselines.md#matched-classical-comparison)

## Detailed task checklist

1. **M** · `ml/src/needlecast_ml/features/reduction.py` · Fit PCA, mutual information selection, and an autoencoder within training folds.
2. **S** · `ml/src/needlecast_ml/features/scaling.py` · Fit ordered bounds that clip held-out inputs into [0, π] and map constants to zero.
3. **S** · [Fitted-features schema](../../ml/artifacts/schemas/fitted-features.json) · Persist the feature order, reducer state, qubit mapping, and clipping rates.

## Deliverables

- Fitted reducers and angle scales.
- Versioned feature schema and qubit mapping.

### Matched ULB results

The runner reused the exact 2,000 M02 training rows for each of seeds 42–46. It fitted scaling, reduction, and angle bounds on those rows. The sweep compared widths 4, 6, 8, and 10 using PCA, mutual-information selection, and a single-bottleneck tanh autoencoder. A fixed class-weighted logistic regression probe scored the complete validation window. The highest mean validation average precision selected the configuration, with ties resolved by narrower width and then method name.

| Reducer | 4 angles | 6 angles | 8 angles | 10 angles |
| --- | ---: | ---: | ---: | ---: |
| PCA | 0.7101 | 0.7210 | **0.7312** | 0.6987 |
| Mutual information | 0.6818 | 0.6741 | 0.6439 | 0.6627 |
| Autoencoder | 0.3996 | 0.4475 | 0.4447 | 0.4286 |

The selected transform maps `pc_1` through `pc_8` to qubits 0–7 in order. Across the five folds and eight outputs, 0.0673% of validation values and 0.0320% of held-out test values needed clipping. Test rows were used only for the selected transforms' range diagnostics. The table contains validation scores from the classical probe.

The offline report contains all 60 transforms, checksums of the source dataset and manifests, and a schema ID for each serialized state. Re-running the sweep produced identical JSON. The exact matched training rows and per-fold transform remain available for M04.

```bash
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2
PYTHONPATH=.:ml/src .venv/bin/python -m needlecast_ml.cli run-reduction datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --matched-report artifacts/m02-ulb-matched-v1.json \
  --output artifacts/m03-ulb-fitted-features-v1.json
```

## Acceptance criteria

- Reducers use training IDs exclusively.
- Reloaded transforms produce the same ordered angles.
- All outputs respect the configured cap and scaling range.

## Test plan

Compare transform parity after serialization and exercise constant columns, unseen extrema, and schema mismatches.

## Risks and mitigations

Feature order can drift when reloading models. Persist and validate a schema ID with ordered names and dimensions.

## Exit checklist

- [x] Verify clipping and constants.
- [x] Check fitted row scope.
- [x] Freeze the reducer per run and verify reloaded output parity.

## Related docs

- [Design reference](../data-and-models.md)
- [Quality gates](quality-gates.md)
- [Dependency map](dependency-map.md)
