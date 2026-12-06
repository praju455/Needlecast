# Needlecast model training and results

This document explains how to reproduce Needlecast's offline fraud-detection experiments from a fresh checkout and records the results through M05. The API and dashboard currently use placeholder fixtures. The model results below come from the original ULB dataset.

## What Needlecast is testing

XGBoost is the proposed first-stage fraud screen. A quantum support vector machine (QSVM) can provide a second score for transactions near the review boundary. The experiment asks whether that selective second opinion catches more fraud at a comparable false-positive rate and acceptable review volume and latency. The completed work measures individual models and kernels. The combined scoring policy is an upcoming experiment.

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

The test ROC column describes ranking at a common FPR cap. It uses the test curve itself, whereas the frozen threshold is chosen using validation only. The supervised QSVM caught about two more fraud cases than RBF-SVM on average at their frozen thresholds. The selected angle kernel also has an exact classical formula. Whether it adds value in the XGBoost cascade remains to be measured. Repeating the run reproduced the ten fitted assets and the result report. [Kernel settings and scoring checks](roadmap/M04-qsvm-core.md#matched-ulb-kernel-comparison)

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

## Add the next experiment

[M06](roadmap/M06-hqnn.md) compares a hybrid quantum neural network (HQNN) with a matched classical neural network. [M07](roadmap/M07-cascade-and-cost.md) tests the combined XGBoost and QSVM policy against full-data XGBoost. The existing held-out window contains 75 fraud cases, so one additional catch changes recall by 1.33 percentage points. Five seeds reveal sensitivity to sampling and initialization on this window.

For each new entry, record the question, revision, dataset and split fingerprints, training rows, seeds, dependency versions, selection rule, exact command, per-seed and aggregate metrics, runtime, and notable failures. Use `artifacts/` for the generated run files and keep the human-readable results here. Keep the ULB CSV in `datasets/`. Both locations are ignored by Git.
