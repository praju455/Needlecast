# Needlecast IEEE-CIS handoff for Aditya

**First deliverable** · A reproducible IEEE-CIS XGBoost baseline before Round 3, if possible. Once the baseline is ready, test whether a QSVM second opinion catches more fraud at the same review workload. If time allows, run a separate offline HQNN comparison on IEEE-CIS.

Needlecast screens transactions with XGBoost and can send borderline cases to a quantum support vector machine (QSVM) for a second score. On ULB, the cascade improved mean average precision from 0.7913 to 0.7959. Both policies caught 56 of 75 frauds at their frozen review thresholds. IEEE-CIS is a second benchmark with a different feature schema. Fit a fresh IEEE-CIS model and record its results separately. [ULB results](model-training.md#m07-held-out-results)

## 1. Get the data and set up the environment

1. Start with a private Kaggle CPU notebook, or use Colab or a local Mac with sufficient memory. Start from commit `49735cf` so the setup is reproducible. Use Python 3.11–3.13.
2. Open the Kaggle data page with your own approved account and complete its access steps. Get `train_transaction.csv` and `train_identity.csv`. The first contains `isFraud`. The supplied `test_*.csv` files are for predictions. Build our labeled holdout from the later portion of the `train_*.csv` data. [Kaggle data and access](https://www.kaggle.com/c/ieee-fraud-detection/data)
3. Keep raw dataset files under `datasets/` locally or in the notebook's approved data location. Keep credentials, per-row predictions, and raw records out of the repo. Share the code and aggregate report with the team. If access blocks progress, send the team the error text and continue with the synthetic fixture check below.

From the repo root, install the ML package and the classical dependencies in your active Python environment. In a Kaggle or Colab notebook, run the commands in a shell cell from the repo root.

```bash
python -m pip install -e ./ml -r ml/requirements/classical.txt
python -m needlecast_ml.cli run-ieee-reduction --help
```

The existing IEEE-CIS runner already joins on `TransactionID`, handles missing identity information, creates chronological splits, and compares logistic regression with and without PCA on a subset of numeric and device features. It currently computes held-out metrics, so use synthetic fixtures for setup checks and save a run on the real data until the evaluation plan is frozen. The XGBoost training runner is the first piece to add. [Existing runner](../ml/src/needlecast_ml/robustness/ieee.py) · [Synthetic fixtures](../ml/tests/test_robustness.py)

```bash
python -m pip install -r ml/requirements/dev.txt
python -m pytest -q ml/tests/test_robustness.py -k ieee
```

## 2. Freeze a split and train XGBoost

1. **Prepare the tables.** Read `isFraud` as the label and `TransactionDT` as the relative time. Left-join the identity table on `TransactionID`. Check key uniqueness and confirm the join preserves the transaction count. Record the share of transactions with identity data.
2. **Freeze the split.** Use earlier rows for training, the next window for validation, and the latest window as the untouched test set. Start with the repo's approximate 60/20/20 chronological split. Keep equal timestamps in one window. Record row counts, fraud counts, prevalence, cutoffs, and a reproducible split identifier. The team's 900–1,500 fraud cases are a planning target. Report how many confirmed fraud cases the holdout actually contains.
3. **Build the baseline.** Start with XGBoost CPU histogram training and a documented set of transaction-time features. Keep `isFraud` and raw `TransactionID` out of the feature matrix. Audit ambiguous features and fit encoders, imputers, or resampling on training rows only. For the first run, class weighting is enough to get a baseline. Record the feature list, parameters, seed, package versions, and runtime.
4. **Pick the review policy on validation.** Agree with the team on a primary review budget or false-positive-rate cap before seeing test results. Record why it suits this dataset, since IEEE-CIS and ULB have different fraud prevalence. Freeze the model and threshold before scoring the holdout. Report the achieved test review volume and false-positive rate alongside recall.

**Baseline done** · A teammate can run your notebook or script from a clean environment, reproduce the split, and obtain a held-out metrics report for XGBoost. This is the Round 3 minimum deliverable.

## 3. Add the QSVM comparison if time permits

1. Keep the same XGBoost screen and test window. Sample a manageable set of training rows for the QSVM, report how many frauds were sampled, and fit the feature reducer on training data. Try eight components as a starting point. Select settings using validation.
2. Re-score only the uncertain cases. Reuse the existing kernel and routing code where possible. Fit any score combiner on chronological out-of-fold training predictions, then freeze the routing band and review thresholds on validation. Measure the complete test window, including cases that bypass QSVM or fall back to XGBoost.
3. Compare **XGBoost alone** and **XGBoost + QSVM** on identical test transactions. For a same-workload comparison, agree on an alert count before opening the test results and report the fraud found among the top-ranked alerts for each model. Also show how the frozen thresholds performed and the share sent to QSVM. If time permits, add a classical second-stage kernel as a matched control. Use Qiskit to show the circuit configuration, depth, and gate count for the selected feature map. [Needlecast evaluation protocol](experiment-protocol.md)

## 4. Optional IEEE-CIS HQNN experiment

After the baseline and cascade work, use PennyLane for an offline **HQNN vs. classical neural network** comparison. Give both models the same IEEE-CIS split, reduced features, matched training rows, and comparable parameter budgets. Record seeds, losses, average precision, fraud recall at the agreed operating point, and fit time. Report this as its own experiment. [Existing HQNN experiment](model-training.md#m06--compare-the-hqnn-and-classical-neural-network)

## What to send back

| Deliverable | What to include |
| --- | --- |
| Reproducible code | Notebook or Python scripts, exact run command, Git commit, package versions, and compute environment |
| Split summary | Dataset version or checksums, time boundaries, rows, frauds, prevalence, and identity join coverage |
| XGBoost results | Average precision, precision–recall curve, fraud caught and missed, false alerts, confusion matrix, review volume, achieved test FPR, and scoring latency |
| Hybrid results, if ready | The same metrics at the agreed review budget, plus QSVM routing share and latency. Include circuit diagnostics and report any ties or regressions. |

Share the split summary and first baseline results as soon as they are ready. Those results are enough for the Round 3 dataset expansion update while the hybrid experiment continues.
