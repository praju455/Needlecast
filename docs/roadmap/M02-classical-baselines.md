# M02 · Classical baselines and metrics

**Status** · Complete. The two full-data baselines and seven matched ULB baselines are verified.

## Objective

Publish matched classical baselines.

## Why it matters

A strong classical reference is necessary to estimate the value of re-scoring.

## Prerequisites and dependencies

[M01](M01-data-layer.md)

## Detailed task checklist

1. **M** · `ml/src/needlecast_ml/classical` · Fit LR, RF, XGBoost, RBF-SVM, random Fourier features, Isolation Forest and MLP with fixed budgets.
2. **M** · `ml/src/needlecast_ml/evaluation` · Run at least five seeds and record average precision, recall at a fixed FPR, F1, MCC, cost, and workload.
3. **S** · `ml/artifacts/schemas` · Validate model metrics, folds, IDs, and threshold provenance.

## Deliverables

- Versioned baseline results, curve data, and reproducible runner configuration.

### Initial full-data baselines

The runner uses the frozen M01 manifest and verifies the source CSV checksum and chronological row IDs. Both models use the same 29 features (`V1`–`V28` and `Amount`) and the same rows. Logistic regression fits its scaler on training rows. Both models use class weights derived from training labels. The five recorded seeds vary XGBoost's row and column subsampling. Logistic regression uses a deterministic solver.

Select logistic regression's `C` from 0.1, 1, and 10, and XGBoost's depth from 3 and 5, using validation average precision. Select each alert threshold on validation with a 0.1% false-positive cap. Within that cap, choose the highest recall, breaking ties in favor of fewer alerts. Evaluate the frozen settings on the last window, with 75 fraud cases among 56,962 transactions. The JSON report records validation trials, thresholds, confusion counts, precision–recall curves, and mean and standard deviation across seeds.

```bash
.venv/bin/python -m pip install -r ml/requirements/classical.txt
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2
PYTHONPATH=.:ml/src .venv/bin/python -m needlecast_ml.cli run-baselines datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --fpr-limit 0.001 --output artifacts/m02-ulb-python313-v1.json
```

Two CPU runs on Python 3.13.9 with pinned scikit-learn 1.7.2 and XGBoost 3.1.2 produced identical JSON. The table reports held-out means across seeds 42–46.

| Model | Average precision | Fraud recall | Actual FPR | F1 | MCC | Alerts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Logistic regression | 0.7460 | 78.67% | 0.0984% | 0.6211 | 0.6347 | 115.0 |
| XGBoost | 0.7913 | 78.13% | 0.0594% | 0.7020 | 0.7061 | 92.4 |

The achieved test FPR differs between models. With 75 test frauds, catching one more case changes a single run's recall by 1.33 percentage points. The reported spread across seeds describes training repeatability on one held-out period. Deployment performance requires separate evaluation on recent transactions and mature fraud labels from the intended environment.

### Matched classical comparison

Each of seeds 42–46 selects 2,000 training rows in chronological order. The sample keeps all 360 training frauds and draws 1,640 genuine transactions without replacement. All seven models share those row IDs and the same ordered 29 ULB features. Validation and test use every row from their frozen M01 windows at the original fraud prevalence.

Logistic regression and XGBoost keep the candidate grids above. The runner compares random forest depths 6 and 12, RBF-SVM `C` values 1 and 10, 128 random Fourier features at gamma 0.03 and 0.1, Isolation Forest subsamples of 128 and 256, and a 24-unit MLP with regularization 0.01 or 0.1. Scaling and probability fitting use training data only. Higher scores indicate greater fraud risk for all models. The Isolation Forest uses the negated anomaly score and ignores training labels during fitting.

The offline artifact records training row IDs, software versions, validation trials and thresholds, held-out confusion counts, average precision, F1, MCC, workload, and precision–recall curves. It also reports illustrative INR costs using a scenario assumption of ₹1 per ULB amount unit and ₹25 review effort plus ₹10 customer friction per false alert. Low and high scenarios halve and double the false-alert charges. The calculation uses the full recorded transaction amount as missed-fraud exposure. These assumptions illustrate cost sensitivity.

```bash
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2
PYTHONPATH=.:ml/src .venv/bin/python -m needlecast_ml.cli run-baselines datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --matched --fpr-limit 0.001 --output artifacts/m02-ulb-matched-v1.json
```

The [matched baseline schema](../../ml/artifacts/schemas/matched-baselines.json) describes the offline artifact.

Two runs produced identical artifacts across all 35 model and seed pairs. The table reports held-out means across seeds. FPR is the achieved test false-positive rate after applying the validation-selected threshold.

| Model | Average precision | Fraud recall | Actual FPR | F1 | MCC | Alerts | Illustrative reference cost (INR) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Logistic regression | 0.6923 | 69.60% | 0.0439% | 0.6822 | 0.6844 | 77.2 | 4,314.51 |
| XGBoost | 0.7864 | 77.33% | 0.0647% | 0.6896 | 0.6959 | 94.8 | 3,877.24 |
| Random forest | 0.7976 | 80.00% | 0.0728% | 0.6854 | 0.6943 | 101.4 | 3,891.19 |
| RBF-SVM | 0.5762 | 68.27% | 0.0735% | 0.6113 | 0.6147 | 93.0 | 6,532.79 |
| Random Fourier features | 0.5156 | 48.53% | 0.0468% | 0.5277 | 0.5320 | 63.0 | 7,303.11 |
| Isolation Forest | 0.0171 | 0.00% | 0.0000% | 0.0000 | 0.0000 | 0.0 | 7,729.26 |
| MLP | 0.6047 | 69.60% | 0.0489% | 0.6733 | 0.6736 | 80.0 | 4,034.78 |

These runs use all 29 released predictors. The feature reduction and the comparisons on the resulting qubit-width inputs follow in M03 and M04.

## Acceptance criteria

- The matched variants share feature budget and row IDs.
- Each run records model and reducer parameters and seed.
- The selected operating threshold comes from validation.

## Test plan

Verify metrics against small known examples and run one split twice with the same seed before running the full comparison.

## Risks and mitigations

Class imbalance can make accuracy misleading. Use average precision and false-alert operating points with the original prevalence.

## Exit checklist

- [x] Lock scoring orientation.
- [x] Record per-seed metrics and curve data in the reproducible offline artifact.
- [x] Validate comparison artifacts.

## Related docs

- [Design reference](../experiment-protocol.md)
- [Quality gates](quality-gates.md)
- [Dependency map](dependency-map.md)
