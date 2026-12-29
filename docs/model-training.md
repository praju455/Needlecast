# Needlecast model training and results

This document explains how to reproduce Needlecast's offline fraud-detection experiments from a fresh checkout and records the results through M07. The API and dashboard can serve approved M07 bundles. The model results below come from the original ULB dataset. See the [first benchmark report](ulb-benchmark.md) for the held-out results, experiment summary and next benchmark tracks.

## What Needlecast is testing

XGBoost is the first-stage fraud screen. A quantum support vector machine (QSVM) can provide a second score for transactions near the review boundary. The experiment asks whether that selective second opinion catches more fraud at a comparable false-positive rate and acceptable review volume and latency. The completed work measures individual models and kernels, the combined scoring policy, and its performance at equal review workload.

A **kernel** measures similarity between two transaction representations. A **feature map** turns the transaction features into a simulated quantum state. The **fidelity kernel** uses the squared overlap between two such states as its similarity score.

### How to read the results

| Term | Meaning |
| --- | --- |
| Average precision (AP) | Summarizes the precision–recall curve. Higher means the model generally ranks fraud ahead of legitimate transactions. |
| Fraud recall | The fraction of actual fraud cases the review threshold catches. |
| False-positive rate (FPR) | The fraction of legitimate transactions the review threshold flags. |
| F1 and MCC | F1 balances precision and recall. The Matthews correlation coefficient (MCC) also accounts for true negatives. |
| Review volume | The total number of alerts, including fraud and legitimate transactions. |
| Validation and test | Validation chooses models and thresholds. The later test window measures the frozen choices. |
| Matched training | Every model in the comparison sees the same training rows for a given seed. |

## Reproduce the experiments

Use Python 3.13 and start in the repository root. The recorded runs used Python 3.13.9, NumPy 2.3.5, scikit-learn 1.7.2, XGBoost 3.1.2, and IBM Qiskit 2.2.3 on an Apple Silicon CPU.

```bash
python3.13 -m venv .venv
source .venv/bin/activate
python -m pip install -r ml/requirements/classical.txt -r ml/requirements/diagnostics.txt -e ml
export OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2
mkdir -p datasets
```

If you already have a compatible virtual environment, activate it and install the same pinned requirements. Download release 3 from the [ULB dataset page](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) and save the unchanged CSV as `datasets/creditcard.csv`. Use a new output filename or directory to repeat an experiment alongside its original output. The numbered sections below follow the required run order.

## M01 · Prepare and freeze the dataset

The benchmark contains 284,807 transactions and 492 fraud cases. A policy that clears every transaction reaches roughly 99.83% accuracy while catching zero frauds. This is why the experiments report AP, fraud recall, and false alerts.

```bash
needlecast-ml prepare-ulb datasets/creditcard.csv \
  --version ulb-2013-kaggle-v3 \
  --expected-sha256 76274b691b16a6c49d3f159c883398e03ccd6d1ee12d9d8ee38f4b4b98551a89 \
  --output artifacts/ulb-2013-kaggle-v3-splits.json
```

| Window | Time in seconds | Transactions | Fraud cases | Fraud rate |
| --- | ---: | ---: | ---: | ---: |
| Training | 0–120,395 | 170,882 | 360 | 0.211% |
| Validation | 120,396–145,247 | 56,963 | 57 | 0.100% |
| Held-out test | 145,248–172,792 | 56,962 | 75 | 0.132% |

The loader uses the 28 anonymized PCA columns and Amount as predictors. Time determines the split, and Class supplies the label. The manifest records the source checksum, boundaries, counts, and exact row IDs. Tied timestamps stay in the same window. The benchmark has no label-availability timestamps. [Data notes](data-and-models.md#verified-ulb-release-and-splits)

## M02 · Fit classical baselines

The full-data run trains logistic regression and XGBoost on all 170,882 training transactions. The matched run uses 2,000 training rows per seed across seven classical models. It keeps all 360 training frauds and draws 1,640 genuine rows without replacement. All models use the original validation and test populations. Training determines class weights, and validation selects the alert threshold under a 0.1% FPR cap. The tables report means across seeds 42–46 and the FPR that actually occurred on test.

```bash
needlecast-ml run-baselines datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --fpr-limit 0.001 --output artifacts/m02-ulb-python313-v1.json

needlecast-ml run-baselines datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --matched --fpr-limit 0.001 --output artifacts/m02-ulb-matched-v1.json
```

| Training budget | Model | AP | Recall | Test FPR | Mean alerts |
| --- | --- | ---: | ---: | ---: | ---: |
| Full | Logistic regression | 0.7460 | 78.67% | 0.0984% | 115.0 |
| Full | XGBoost | 0.7913 | 78.13% | 0.0594% | 92.4 |
| Matched | Logistic regression | 0.6923 | 69.60% | 0.0439% | 77.2 |
| Matched | XGBoost | 0.7864 | 77.33% | 0.0647% | 94.8 |
| Matched | Random forest | 0.7976 | 80.00% | 0.0728% | 101.4 |
| Matched | RBF-SVM | 0.5762 | 68.27% | 0.0735% | 93.0 |
| Matched | Random Fourier features | 0.5156 | 48.53% | 0.0468% | 63.0 |
| Matched | Isolation Forest | 0.0171 | 0.00% | 0.0000% | 0.0 |
| Matched | Classical MLP | 0.6047 | 69.60% | 0.0489% | 80.0 |

Matched random forest had the highest AP. Full-data XGBoost remains the planned operational screen and the primary cascade comparison. The full JSON reports preserve test F1, MCC, confusion counts, and precision–recall curves. The matched report also records FPR and workload per seed, plus the illustrative cost scenarios. [Model settings and cost results](roadmap/M02-classical-baselines.md#matched-classical-comparison)

## M03 · Reduce 29 features to quantum inputs

PCA combines features into components that capture variation. Mutual information selects individual features with stronger statistical relationships to the label. An autoencoder learns a compact representation by trying to reconstruct its input. Each reducer and angle scaler was trained on the same M02 rows. A fixed logistic-regression probe measured each reducer's validation AP. The training minimum and maximum of each reduced feature map to 0 and π, with values outside that range clipped.

```bash
needlecast-ml run-reduction datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --matched-report artifacts/m02-ulb-matched-v1.json \
  --output artifacts/m03-ulb-fitted-features-v1.json
```

| Reducer | 4 features | 6 features | 8 features | 10 features |
| --- | ---: | ---: | ---: | ---: |
| PCA | 0.7101 | 0.7210 | **0.7312** | 0.6987 |
| Mutual information | 0.6818 | 0.6741 | 0.6439 | 0.6627 |
| Autoencoder | 0.3996 | 0.4475 | 0.4447 | 0.4286 |

Eight PCA components gave the highest mean validation AP and were selected for M04. All 60 fitted transforms reproduced byte for byte. Mean clipping across the five selected transforms was 0.0673% on validation and 0.0320% on test. The test window measured clipping without participating in reducer selection. [Reducer checks and frozen transforms](roadmap/M03-feature-reduction.md#matched-ulb-results)

## M04 · Train the QSVM and matched kernel controls

The supervised QSVM, RBF-SVM, and random Fourier feature models share the same eight transformed inputs and 2,000 training rows per seed. The QSVM compares angle, ZZ-style, and IQP-style encodings using exact NumPy statevector simulation. Tuning uses the same 4,153 validation transactions, including all 57 validation frauds. Final threshold selection uses the full validation window. The one-class QSVM fits only the genuine training rows and tests whether unusual cases can surface without fraud examples in its fit.

```bash
needlecast-ml run-qsvm datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --features artifacts/m03-ulb-fitted-features-v1.json \
  --cache-dir artifacts/m04-state-cache --output artifacts/m04-ulb-kernels-v1
```

| Model | Test AP | Recall at frozen threshold | Test FPR | Test ROC recall at ≤0.1% FPR |
| --- | ---: | ---: | ---: | ---: |
| Supervised QSVM | 0.7365 | 73.07% | 0.0591% | 75.20% |
| RBF-SVM | 0.7146 | 70.40% | 0.0686% | 73.07% |
| Random Fourier features | 0.6950 | 68.00% | 0.0594% | 69.87% |
| One-class QSVM | 0.0241 | 0.00% | 0.0000% | 0.00% |

The test ROC column describes ranking at a common FPR cap. It uses the test curve itself, whereas the frozen threshold is chosen using validation only. The supervised QSVM caught about two more fraud cases than RBF-SVM on average at their frozen thresholds. The selected angle kernel also has an exact classical formula. The [cascade comparison](#m07-held-out-results) measures the value of adding QSVM to XGBoost. Repeating the run reproduced the ten fitted assets and the result report. [Kernel settings and scoring checks](roadmap/M04-qsvm-core.md#matched-ulb-kernel-comparison)

## M05 · Diagnose the kernels and circuits

The diagnostic sweep uses 114 fixed validation rows, with 57 genuine and 57 fraudulent transactions. It covers three maps, four widths, two bandwidths, and five folds for 120 comparisons. Off-diagonal variance describes how much kernel values between different rows spread out. Centered alignment describes how closely the similarity pattern follows class labels on this sample. Alignment fell from 4 to 10 features for all six map and bandwidth combinations.

```bash
needlecast-ml run-diagnostics datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --features artifacts/m03-ulb-fitted-features-v1.json \
  --kernels artifacts/m04-ulb-kernels-v1/report.json \
  --output artifacts/m05-ulb-diagnostics-v1
```

| Matched kernel | Mean off-diagonal variance | Mean centered alignment |
| --- | ---: | ---: |
| Supervised QSVM | 0.00845 | 0.3791 |
| RBF-SVM | 0.02741 | 0.4160 |
| Random Fourier features | 0.00883 | 0.3963 |

| Eight-qubit map | Raw depth | Transpiled depth | Raw gates | Transpiled gates | Transpiled two-qubit gates |
| --- | ---: | ---: | ---: | ---: | ---: |
| Angle | 2 | 4 | 16 | 32 | 0 |
| ZZ-style | 18 | 45 | 46 | 87 | 26 |
| IQP-style | 50 | 386 | 176 | 766 | 559 |

The circuit comparison uses IBM Qiskit and a synthetic bidirectional line at bandwidth 0.5. The report records the compiler seed, basis, layout, and optimization level. The eight SVG exports include the class-sorted heatmaps, sweep chart, and raw and compiled circuits. The report's circuit fidelity checks are ideal simulation results. [Diagnostics and compiler settings](roadmap/M05-quantum-diagnostics.md#ulb-diagnostics-results)

These pictures show the three circuits before compiling, with θ for the payment being scored and φ for a stored example. The model uses Angle. The dashboard's Diagnostics page shows the same drawings.

![Angle circuit with 8 qubits, 16 gates and no links between qubits](diagrams/img/angle-circuit.png)

![ZZ circuit with 8 qubits, 46 gates and 14 links between neighbouring qubits](diagrams/img/zz-circuit.png)

![IQP circuit with 8 qubits, 176 gates and 112 links between qubits](diagrams/img/iqp-circuit.png)

## M06 · Compare the HQNN and classical neural network

```bash
python -m pip install -r ml/requirements/hqnn.txt
python -m needlecast_ml.cli run-hqnn datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --features artifacts/m03-ulb-fitted-features-v1.json \
  --output artifacts/m06-ulb-hqnn-v1
```

Each seed uses the same 2,000 training rows and the same fitted eight-feature PCA transform across four conditions. Both models use a four-unit classical encoder and a one-output classifier head. The HQNN middle block embeds the encoder output with Y rotations, applies two trainable layers of X and Y rotations and ring CNOT gates, and returns four Z expectation values. The MLP middle block uses a bias-free dense layer with a tanh activation. Both models have **57 trainable parameters**, with identical starting weights in the shared encoder and head for each seed.

Both architectures train once with weighted binary cross-entropy and once with weighted focal loss ($\gamma = 2$). The positive class is weighted by the training ratio of legitimate transactions to fraud cases, 1,640 to 360. The runs use Adam at a learning rate of 0.01, batches of 128, and up to 12 epochs with patience of three. The earliest checkpoint with the highest average precision on the full validation window is kept. Each run chooses its review threshold on validation at a 0.10% false-positive-rate cap and applies that threshold to the same chronological test window, with 56,962 transactions and 75 fraud cases.

The report records the fit row IDs, preprocessing and dataset checksums, per-epoch loss and validation AP, thresholds, test precision–recall curves, confusion counts, gradient summaries, and CPU training time including validation. Each saved `.npz` checkpoint is reloaded and checked against the original scores on a validation sample. PennyLane `default.qubit` runs four qubits in exact CPU simulation with backpropagation. Layer-level variance summarizes gradients across optimizer updates. Measuring how gradients scale with circuit width or depth would require more circuit configurations. [M06 milestone](roadmap/M06-hqnn.md)

### M06 held-out results

Values are means across five seeds. Fraud recall, false-positive rate, review count, F1, and MCC use each run's frozen validation threshold. The test ROC column is a retrospective comparison at a common 0.10% test FPR cap. It measures ranking performance at that cap independently of how the frozen thresholds performed.

| Model and loss | Test AP | Fraud recall | Test FPR | Test ROC recall at 0.10% FPR | Reviews | F1 | MCC | Fit and validation time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Classical MLP, weighted BCE | 0.7441 | 75.47% | 0.0703% | 76.27% | 96.6 | 0.6613 | 0.6668 | ~0.2 s |
| HQNN, weighted BCE | 0.6607 | 63.47% | 0.0496% | 68.53% | 75.8 | 0.6313 | 0.6343 | ~7 s |
| Classical MLP, weighted focal | 0.7499 | 74.13% | 0.0489% | 76.00% | 83.4 | 0.7041 | 0.7053 | ~0.2 s |
| HQNN, weighted focal | 0.6732 | 68.00% | 0.0749% | 68.53% | 93.6 | 0.6222 | 0.6255 | ~6 s |

The matched MLP had higher mean AP and recall at the common FPR cap with both losses. Focal loss increased the HQNN's mean recall at its frozen threshold from 63.47% to 68.00%, with mean review volume rising from 75.8 to 93.6. At the common test FPR cap, the average recall was 68.53% for both HQNN losses. Seed 45 produced the lowest HQNN test AP under both losses, and the focal run flagged 99 legitimate transactions in that seed. These results describe one four-qubit design on one historical test window. The runtime values are rounded observations from an Apple Silicon CPU with PennyLane 0.43.3 and PyTorch 2.9.1. They measure training with checkpoint validation.

The mean gradient variance across seeds was `2.51e-3` in the first and `8.86e-4` in the second quantum layer with weighted BCE. Under weighted focal loss, the corresponding values were `5.82e-4` and `1.76e-4`. The raw report also includes the classical layers' variance, optimizer update counts, and gradient norms.

Repeated runs on the same machine reproduced the checkpoint hashes, thresholds, epoch histories, metrics, and gradient summaries exactly. Runtime varied across repetitions.

## M07 · Evaluate the XGBoost and QSVM cascade

```bash
python -m needlecast_ml.cli run-cascade datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --features artifacts/m03-ulb-fitted-features-v1.json \
  --kernels artifacts/m04-ulb-kernels-v1/report.json \
  --output artifacts/m07-ulb-cascade-v1
```

For each of seeds 42–46, fit the depth-five XGBoost screen from M02 on the full training window and reuse the supervised QSVM published in M04. Train the sigmoid calibrator and logistic combiner on predictions from three expanding chronological folds **inside** the original training period. Each fold fits XGBoost on its earlier prefix and fits the reducer and QSVM on a 2,000-row subset from that prefix. It then predicts only the later fold. The opening 40% of the training period seeds the first fit. The fixed model configurations come from the earlier ULB experiments. Use the original class prevalence for the calibrator and combiner.

Validation selects thresholds under a 0.20% flagged-review cap and a 0.10% false-positive-rate cap. At each routing budget, search up to three inclusive score bands around the standalone classical threshold. The classical thresholds for bypass and fallback use the independently validated XGBoost-only rule. For successful re-scoring, fit a separate decision threshold within the remaining alert budget. Select the lowest reference-cost policy under a 5% routing cap, breaking cost ties toward fewer quantum calls and then fewer reviews. Freeze every candidate policy before evaluating the later test period.

The illustrative cost adds the amount of each missed fraud and the sum of review cost and friction for each false alert. It assumes ₹1 per ULB amount unit for scenario calculations. The low, reference, and high scenarios use ₹17.50, ₹35, and ₹70 per false alert. The cost figures exclude compute and represent a sensitivity analysis under those assumptions.

### M07 held-out results

The test window contained 56,962 transactions and 75 fraud cases. The table shows means across five seeds. Recall, alerts, and estimated cost use the validation-frozen thresholds. Test ROC recall is a retrospective ranking comparison at the common 0.10% test false-positive-rate cap.

| Validation routing budget | Test share routed | Test AP | Fraud recall | Test ROC recall at 0.10% FPR | Reviews | Reference cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0% · XGBoost alone | 0.00% | 0.7913 | 74.67% | 79.73% | 62.6 | ₹3,865.54 |
| 1% | 0.83% | 0.7964 | 74.67% | 80.00% | 62.8 | ₹3,872.54 |
| 2.5% | 2.04% | 0.7962 | 74.67% | 80.00% | 62.6 | ₹3,865.54 |
| 5% | 4.23% | 0.7966 | 74.67% | 80.00% | 62.8 | ₹3,872.54 |
| 10% | 8.75% | 0.7967 | 74.67% | 80.00% | 62.8 | ₹3,872.54 |
| Validation-selected policy | 0.69% | 0.7959 | 74.67% | 80.00% | 62.8 | ₹3,872.54 |

The selected policy used the 1% band on four seeds and XGBoost alone on seed 45. The test operating point caught **56 of 75 fraud cases in all five seeds** for both policies. The selected policy averaged 0.01195% test FPR, F1 of 0.8128, and MCC of 0.8158. XGBoost alone averaged 0.01160% test FPR, F1 of 0.8140, and MCC of 0.8171. The one additional catch in the retrospective ROC comparison occurs in seed 44. All five seeds share one historical test window.

| Assumed cost per false alert | XGBoost alone | Validation-selected policy | Difference |
| --- | ---: | ---: | ---: |
| ₹17.50 | ₹3,750.04 | ₹3,753.54 | ₹3.50 |
| ₹35.00 | ₹3,865.54 | ₹3,872.54 | ₹7.00 |
| ₹70.00 | ₹4,096.54 | ₹4,110.54 | ₹14.00 |

The reference cost per transaction was about ₹0.06786 for XGBoost alone and ₹0.06798 for the selected policy. Repeat runs on the same CPU reproduced the policy and model hashes, confusion matrices, and ranking metrics. The report stores the PR curves and the exact routing, fallback, threshold, cost, and latency results for each seed and band.

| CPU single-transaction sample | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| XGBoost-only stream | 0.136 ms | 0.191 ms | 0.274 ms |
| Validation-selected stream | 0.136 ms | 0.184 ms | 0.327 ms |
| Samples eligible for QSVM re-scoring | 0.288 ms | 0.360 ms | 0.484 ms |

Latency values are means of per-seed percentiles on Apple Silicon. The first two rows use 512 evenly spaced test transactions per seed. The last row samples up to 64 eligible transactions per seed from the best routed alternative. The local stage includes feature transformation, scoring, and decision logic. Peak RSS across the entire offline experiment was about 644 MiB. No late results were observed in the measured sample. A simulated complete quantum outage reproduced the XGBoost-only decisions for every test transaction. The local 20 ms cutoff rejects late results after they return. Request isolation and a hard serving timeout belong to M08.

### M07 per-seed confusion counts

Each cell shows **TN / FP / FN / TP** at the frozen threshold.

| Policy | Seed 42 | Seed 43 | Seed 44 | Seed 45 | Seed 46 |
| --- | ---: | ---: | ---: | ---: | ---: |
| XGBoost alone | 56,880 / 7 / 19 / 56 | 56,880 / 7 / 19 / 56 | 56,880 / 7 / 19 / 56 | 56,881 / 6 / 19 / 56 | 56,881 / 6 / 19 / 56 |
| Validation-selected policy | 56,879 / 8 / 19 / 56 | 56,880 / 7 / 19 / 56 | 56,881 / 6 / 19 / 56 | 56,881 / 6 / 19 / 56 | 56,880 / 7 / 19 / 56 |

### Equal review workload replay

The replay used each seed's frozen XGBoost alert count as the review budget. It ranked the same test transactions by hybrid score and took exactly that many alerts, breaking score ties by frozen test order. Each seed allowed 62 or 63 reviews. Both policies selected the same 56 fraud cases in each seed, with zero frauds added to or removed from review. The replay uses the same held-out labels as the original ULB evaluation and leaves the serving thresholds unchanged.

```bash
PYTHONPATH=.:ml/src python scripts/compare_ulb_review_workload.py \
  datasets/creditcard.csv artifacts/ulb-2013-kaggle-v3-splits.json \
  artifacts/release-candidate-v0.1.0
```

### Validation-selected routing and score blends

This follow-up reuses the five saved M07 XGBoost and QSVM pairs. We tested five distinct score bands per seed by shifting the band around or below the XGBoost cutoff. Each candidate routed at most 1% of the validation rows. We also tested an additive adjustment to the XGBoost log odds based on the second-stage margin. The adjustment centers that margin on the routed validation median and divides by the interquartile range. Five weights control how much the second opinion changes the score. The classical RBF-SVM control used the same 2,000 training rows, eight fitted PCA inputs, and test routing band as the joint QSVM challenger.

Each candidate family selected its band and blend on validation by frauds caught at the frozen XGBoost workload. Validation AP and fewer routed cases resolved ties. The test replay applied the selected rankers to the same ULB transactions, with 63 review slots for seeds 42–44 and 62 for seeds 45–46, as determined by the original XGBoost cutoff. The five seeds share the previously evaluated ULB test window, so these are exploratory results.

| Policy | Test frauds caught across seeds 42–46 | Mean test AP | Mean test share routed |
| --- | --- | ---: | ---: |
| XGBoost alone | 56, 56, 56, 56, 56 | 0.7913 | 0% |
| Published hybrid | 56, 56, 56, 56, 56 | 0.7959 | 0.69% |
| QSVM with a new score blend | 56, 56, 56, 56, 56 | 0.7956 | 0.69% |
| QSVM with validation-selected routing | 56, 56, 56, 56, 56 | 0.7959 | 0.82% |
| QSVM with validation-selected routing and blend | 56, 56, 56, 56, 56 | 0.7955 | 0.82% |
| RBF-SVM blend on the joint QSVM routing band | 56, 56, 56, 56, 55 | 0.7946 | 0.82% |

In seed 42, validation selected the published routing band again. It reached 8 of the 19 frauds that XGBoost missed, and the new blend added zero frauds to the 63 available review slots. Across all five seeds, every QSVM variant selected the same frauds as XGBoost in the equal-workload replay. RBF-SVM dropped one fraud from review in seed 46. The published hybrid retained the highest mean AP before rounding.

```bash
PYTHONPATH=.:ml/src OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 \
  python scripts/evaluate_ulb_reranking.py datasets/creditcard.csv \
  artifacts/ulb-2013-kaggle-v3-splits.json artifacts/release-candidate-v0.1.0 \
  > artifacts/ulb-reranking-v1.json
```

### Four or eight qubits

We repeated the hybrid with four PCA components instead of eight. Each width had the same QSVM tuning grid, routing band, and number of reviews. Validation chose the angle map for both. The eight-qubit run reproduces the published scores.

| Measure | 4 qubits | 8 qubits |
| --- | ---: | ---: |
| Mean variance kept by PCA | 58.07% | 74.25% |
| Mean validation AP, reducer check | 0.7101 | 0.7312 |
| Mean validation AP, QSVM tuning rows | 0.7688 | 0.7761 |
| Test frauds caught with the published blend, seeds 42–46 | 57, 57, 56, 56, 56 | 56, 56, 56, 56, 56 |
| Test frauds caught with a refitted blend, seeds 42–46 | 56, 57, 56, 56, 56 | 56, 56, 56, 56, 56 |
| Mean test AP with the published blend | 0.7975 | 0.7964 |

The extra fraud is the same payment in both seeds. With the blend refitted for four qubits, it was caught only in seed 43. We keep eight components because validation selected them without using test results. The test window had already been viewed, so this comparison is exploratory. The small test difference does not show that either width catches more fraud.

```bash
PYTHONPATH=.:ml/src OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 \
  python scripts/evaluate_ulb_qubits.py datasets/creditcard.csv \
  artifacts/ulb-2013-kaggle-v3-splits.json artifacts \
  > frontend/src/content/qubits-ulb.json
```

### Score combiners for disagreement cases

We trained a logistic regression model on the original training window to find cases below the XGBoost routing band that another model considered risky. Within each batch replay, we replaced the lowest-scoring quarter of the original routing slots with the highest logistic regression scores from below the band. The number of second-stage calls and analyst reviews matched the published hybrid and XGBoost review budget, respectively.

Each new combiner fitted the disagreement cases in the validation window. One used XGBoost and logistic regression scores. The other two added either a QSVM or classical RBF-SVM score. The kernels used the same matched training rows and eight-component PCA transform. Every comparison on the new route retained the original QSVM combiner for the cases that stayed in the band.

| Method | Frauds caught per run | Mean test AP |
| --- | --- | ---: |
| XGBoost alone | 56 of 75 | 0.79228 |
| Published hybrid | 56 of 75 | 0.79800 |
| Disagreement routing with original combiner | 56 of 75 | 0.79740 |
| Specialist using only XGBoost and logistic regression scores on disagreement cases | 56 of 75 | 0.80064 |
| Specialist with QSVM on disagreement cases | 56 of 75 | 0.80064 |
| Specialist with RBF-SVM on disagreement cases | 56 of 75 | 0.80061 |

The table covers seeds 42, 43, 44, and 46. Seed 45's published policy had zero second-stage calls. Each specialist trained on 142 disagreement cases with one labeled fraud per seed. In seed 43, the new route reached three additional frauds that XGBoost had missed. They stayed below the review queue in all variants. The three specialist rankers had nearly identical mean AP. This is an exploratory batch replay on the previously examined ULB test window.

```bash
PYTHONPATH=.:ml/src OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 \
  python scripts/evaluate_ulb_disagreement.py datasets/creditcard.csv \
  artifacts/ulb-2013-kaggle-v3-splits.json artifacts/release-candidate-v0.1.0 \
  > artifacts/ulb-disagreement-v1.json
```

## Per-seed test results

Each cell shows **AP / fraud recall** for the indicated seed. The run files preserve the full precision and the actual FPR for each seed.

| Run | Seed 42 | Seed 43 | Seed 44 | Seed 45 | Seed 46 |
| --- | ---: | ---: | ---: | ---: | ---: |
| M02 full logistic regression | 0.7460 / 78.67% | 0.7460 / 78.67% | 0.7460 / 78.67% | 0.7460 / 78.67% | 0.7460 / 78.67% |
| M02 full XGBoost | 0.7982 / 80.00% | 0.7913 / 78.67% | 0.7905 / 78.67% | 0.7875 / 76.00% | 0.7891 / 77.33% |
| M02 matched logistic regression | 0.7606 / 76.00% | 0.7790 / 76.00% | 0.7520 / 74.67% | 0.5060 / 49.33% | 0.6642 / 72.00% |
| M02 matched XGBoost | 0.7853 / 78.67% | 0.7869 / 77.33% | 0.7972 / 78.67% | 0.7814 / 76.00% | 0.7813 / 76.00% |
| M02 matched random forest | 0.7897 / 77.33% | 0.7987 / 82.67% | 0.7935 / 80.00% | 0.8098 / 81.33% | 0.7962 / 78.67% |
| M02 matched RBF-SVM | 0.5519 / 68.00% | 0.5456 / 65.33% | 0.5674 / 68.00% | 0.6261 / 69.33% | 0.5898 / 70.67% |
| M02 matched Fourier features | 0.5373 / 42.67% | 0.5709 / 58.67% | 0.6074 / 58.67% | 0.3725 / 42.67% | 0.4899 / 40.00% |
| M02 matched Isolation Forest | 0.0134 / 0.00% | 0.0160 / 0.00% | 0.0223 / 0.00% | 0.0148 / 0.00% | 0.0190 / 0.00% |
| M02 matched MLP | 0.6352 / 69.33% | 0.6253 / 76.00% | 0.6578 / 72.00% | 0.5610 / 61.33% | 0.5444 / 69.33% |
| M04 supervised QSVM | 0.7388 / 74.67% | 0.7432 / 74.67% | 0.7588 / 76.00% | 0.7041 / 68.00% | 0.7378 / 72.00% |
| M04 matched RBF-SVM | 0.6753 / 66.67% | 0.7160 / 70.67% | 0.7438 / 70.67% | 0.7077 / 69.33% | 0.7302 / 74.67% |
| M04 matched Fourier features | 0.6607 / 65.33% | 0.7267 / 72.00% | 0.7538 / 70.67% | 0.6496 / 65.33% | 0.6841 / 66.67% |
| M04 one-class QSVM | 0.0263 / 0.00% | 0.0299 / 0.00% | 0.0297 / 0.00% | 0.0128 / 0.00% | 0.0220 / 0.00% |
| M06 MLP, weighted BCE | 0.7447 / 72.00% | 0.7342 / 74.67% | 0.7458 / 77.33% | 0.7604 / 78.67% | 0.7352 / 74.67% |
| M06 HQNN, weighted BCE | 0.7130 / 70.67% | 0.6808 / 54.67% | 0.7166 / 69.33% | 0.4526 / 50.67% | 0.7404 / 72.00% |
| M06 MLP, weighted focal | 0.7651 / 74.67% | 0.7401 / 74.67% | 0.7276 / 72.00% | 0.7618 / 74.67% | 0.7548 / 74.67% |
| M06 HQNN, weighted focal | 0.7327 / 72.00% | 0.7018 / 74.67% | 0.7377 / 73.33% | 0.4677 / 49.33% | 0.7262 / 70.67% |

## Confusion matrices and additional test metrics

Fraud is the positive class. A true positive (TP) is fraud flagged for review. A false positive (FP) is a legitimate transaction flagged for review. A false negative (FN) is missed fraud. A true negative (TN) is a legitimate transaction left unflagged.

### Example confusion matrix

This is the full-data XGBoost run for seed 42 at its validation-selected threshold.

| Actual class | Left unflagged | Flagged for review |
| --- | ---: | ---: |
| Legitimate | 56,843 TN | 44 FP |
| Fraud | 15 FN | 60 TP |

### Precision, accuracy, F1, and MCC

The table uses the same frozen thresholds and held-out window as the earlier results. Each value is the mean across five seeds. Precision is the fraction of alerts that were fraud. Runs with zero alerts contribute zero precision. Accuracy is the fraction of all correct decisions, so it is heavily influenced by the 56,887 legitimate transactions in the test window.

| Run | Precision | Accuracy | F1 | MCC |
| --- | ---: | ---: | ---: | ---: |
| M02 full logistic regression | 51.30% | 99.8736% | 0.6211 | 0.6347 |
| M02 full XGBoost | 64.09% | 99.9119% | 0.7020 | 0.7061 |
| M02 matched logistic regression | 67.88% | 99.9161% | 0.6822 | 0.6844 |
| M02 matched XGBoost | 63.29% | 99.9056% | 0.6896 | 0.6959 |
| M02 matched random forest | 60.87% | 99.9010% | 0.6854 | 0.6943 |
| M02 matched RBF-SVM | 55.56% | 99.8848% | 0.6113 | 0.6147 |
| M02 matched Fourier features | 58.97% | 99.8855% | 0.5277 | 0.5320 |
| M02 matched Isolation Forest | 0.00% | 99.8683% | 0.0000 | 0.0000 |
| M02 matched MLP | 65.35% | 99.9112% | 0.6733 | 0.6736 |
| M04 supervised QSVM | 63.16% | 99.9056% | 0.6738 | 0.6770 |
| M04 RBF-SVM | 58.83% | 99.8926% | 0.6370 | 0.6410 |
| M04 Fourier features | 61.30% | 99.8985% | 0.6424 | 0.6439 |
| M04 one-class QSVM | 0.00% | 99.8683% | 0.0000 | 0.0000 |
| M06 MLP, weighted BCE | 59.22% | 99.8975% | 0.6613 | 0.6668 |
| M06 HQNN, weighted BCE | 64.21% | 99.9024% | 0.6313 | 0.6343 |
| M06 MLP, weighted focal | 67.32% | 99.9171% | 0.7041 | 0.7053 |
| M06 HQNN, weighted focal | 58.02% | 99.8831% | 0.6222 | 0.6255 |

### Confusion counts for every seed

Each cell shows **TN / FP / FN / TP** for one run. Each matrix covers the same 56,962 test transactions, including 75 fraud cases. These counts give the exact number of false alerts, missed frauds, and transactions sent to review at the frozen threshold.

| Run | Seed 42 | Seed 43 | Seed 44 | Seed 45 | Seed 46 |
| --- | ---: | ---: | ---: | ---: | ---: |
| M02 full logistic regression | 56,831 / 56 / 16 / 59 | 56,831 / 56 / 16 / 59 | 56,831 / 56 / 16 / 59 | 56,831 / 56 / 16 / 59 | 56,831 / 56 / 16 / 59 |
| M02 full XGBoost | 56,843 / 44 / 15 / 60 | 56,849 / 38 / 16 / 59 | 56,846 / 41 / 16 / 59 | 56,862 / 25 / 18 / 57 | 56,866 / 21 / 17 / 58 |
| M02 matched logistic regression | 56,858 / 29 / 18 / 57 | 56,863 / 24 / 18 / 57 | 56,864 / 23 / 19 / 56 | 56,871 / 16 / 38 / 37 | 56,854 / 33 / 21 / 54 |
| M02 matched XGBoost | 56,843 / 44 / 16 / 59 | 56,829 / 58 / 17 / 58 | 56,841 / 46 / 16 / 59 | 56,875 / 12 / 18 / 57 | 56,863 / 24 / 18 / 57 |
| M02 matched random forest | 56,874 / 13 / 17 / 58 | 56,836 / 51 / 13 / 62 | 56,840 / 47 / 15 / 60 | 56,831 / 56 / 14 / 61 | 56,847 / 40 / 16 / 59 |
| M02 matched RBF-SVM | 56,836 / 51 / 24 / 51 | 56,844 / 43 / 26 / 49 | 56,837 / 50 / 24 / 51 | 56,860 / 27 / 23 / 52 | 56,849 / 38 / 22 / 53 |
| M02 matched Fourier features | 56,862 / 25 / 43 / 32 | 56,861 / 26 / 31 / 44 | 56,865 / 22 / 31 / 44 | 56,841 / 46 / 43 / 32 | 56,873 / 14 / 45 / 30 |
| M02 matched Isolation Forest | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 |
| M02 matched MLP | 56,863 / 24 / 23 / 52 | 56,860 / 27 / 18 / 57 | 56,861 / 26 / 21 / 54 | 56,861 / 26 / 29 / 46 | 56,851 / 36 / 23 / 52 |
| M04 supervised QSVM | 56,840 / 47 / 19 / 56 | 56,851 / 36 / 19 / 56 | 56,853 / 34 / 18 / 57 | 56,849 / 38 / 24 / 51 | 56,874 / 13 / 21 / 54 |
| M04 RBF-SVM | 56,839 / 48 / 25 / 50 | 56,839 / 48 / 22 / 53 | 56,867 / 20 / 22 / 53 | 56,861 / 26 / 23 / 52 | 56,834 / 53 / 19 / 56 |
| M04 Fourier features | 56,842 / 45 / 26 / 49 | 56,867 / 20 / 21 / 54 | 56,868 / 19 / 22 / 53 | 56,848 / 39 / 26 / 49 | 56,841 / 46 / 25 / 50 |
| M04 one-class QSVM | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 | 56,887 / 0 / 75 / 0 |
| M06 MLP, weighted BCE | 56,859 / 28 / 21 / 54 | 56,855 / 32 / 19 / 56 | 56,834 / 53 / 17 / 58 | 56,837 / 50 / 16 / 59 | 56,850 / 37 / 19 / 56 |
| M06 HQNN, weighted BCE | 56,851 / 36 / 22 / 53 | 56,878 / 9 / 34 / 41 | 56,853 / 34 / 23 / 52 | 56,850 / 37 / 37 / 38 | 56,862 / 25 / 21 / 54 |
| M06 MLP, weighted focal | 56,866 / 21 / 19 / 56 | 56,855 / 32 / 19 / 56 | 56,846 / 41 / 21 / 54 | 56,870 / 17 / 19 / 56 | 56,859 / 28 / 19 / 56 |
| M06 HQNN, weighted focal | 56,859 / 28 / 21 / 54 | 56,859 / 28 / 19 / 56 | 56,862 / 25 / 20 / 55 | 56,788 / 99 / 38 / 37 | 56,854 / 33 / 22 / 53 |

## Add the next experiment

[M08](roadmap/M08-serving.md) added a scoring service for validated bundles. Activation defaults to XGBoost and allows the selected QSVM routing policy for shadow evaluation. [Serving commands](serving-and-deployment.md#run-artifact-backed-scoring)

[M10](roadmap/M10-robustness-and-scale.md) reused the saved M07 models for ULB drift, outage, and noise testing. The separate PaySim run trained a small classical feature set and timed up to one million distinct test transactions.

For each new entry, record the question, revision, dataset and split fingerprints, training rows, seeds, dependency versions, selection rule, exact command, per-seed and aggregate metrics, runtime, and notable failures. Use `artifacts/` for the generated run files and keep the human-readable results here. Keep the ULB CSV in `datasets/`. Both locations are ignored by Git.
