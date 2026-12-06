# M10 · Robustness and scale

**Status** · ULB robustness and PaySim scale complete. IEEE-CIS access pending.

## Objective

Stress-test drift, noise and scale.

## Why it matters

Model behavior can change when data or the simulation conditions shift.

## Prerequisites and dependencies

[M05](M05-quantum-diagnostics.md), [M06](M06-hqnn.md), [M07](M07-cascade-and-cost.md)

## Detailed task checklist

1. **M** · `ml/src/needlecast_ml/robustness` · Evaluate later chronological windows, drift, calibration, shot sensitivity and noise.
2. **M** · `ml/src/needlecast_ml/data` · Use approved IEEE-CIS data for reduction and document scale with PaySim or Sparkov on classical baselines.
3. **S** · `docs/experiment-protocol.md` · Record optional hardware feasibility separately with hardware and simulator settings.

## Deliverables

- Versioned drift, noise, and scale evidence.
- Optional hardware feasibility note.

## Acceptance criteria

- Metrics include operating points and workload for each period.
- Noise comparisons share paired input samples.
- Scale measurements record provenance and resources.

## Test plan

Freeze ID lists and seed simulator settings; repeat workloads and confirm both failure and drift indicators appear when injected.

## Risks and mitigations

Dataset access and hardware scheduling can differ. Record availability and prioritize simulator and classical reproducibility.

## Exit checklist

- [x] Record ULB drift and PaySim resource metrics.
- [x] Validate paired shot and simulator settings across repeat runs.
- [x] Record the IEEE-CIS access blocker and hardware feasibility.

## Reproduce the completed runs

```bash
export PYTHONPATH=.:ml/src OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2
python -m needlecast_ml.cli run-robustness datasets/creditcard.csv \
  --manifest artifacts/ulb-2013-kaggle-v3-splits.json \
  --cascade artifacts/m07-ulb-cascade-v1/report.json \
  --output artifacts/m10-ulb-robustness-v1.json

kaggle datasets download -d ealaxi/paysim1 -p datasets
python -m needlecast_ml.cli run-paysim datasets/paysim1.zip \
  --output artifacts/m10-paysim-scale-v1.json
```

Both reports include dataset provenance and ordered row checksums. The ULB report reproduced byte for byte. Both PaySim runs reproduced split IDs and test metrics, and each timed workload reproduced its scores across three repetitions. Timing and peak memory were measured independently.

## ULB drift and outages

The three periods are consecutive sections of the held-out test split. Timestamp ties remain together. Metrics use the recorded thresholds and five M07 seeds. PSI uses fixed validation deciles with a half-count per bin. A feature PSI of at least 0.20 is a screening signal for this study.

| Held-out period in seconds | Rows | Fraud | XGBoost AP | Cascade AP | Recall, both | Mean cascade alerts | Maximum feature PSI |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 145,248–153,344 | 18,986 | 32 | 0.8575 | 0.8631 | 75.00% | 25.0 | 0.0105 |
| 153,345–162,062 | 18,988 | 31 | 0.8184 | 0.8205 | 80.65% | 25.0 | 0.0519 |
| 162,063–172,792 | 18,988 | 12 | 0.5538 | 0.5727 | 58.33% | 12.8 | 0.0838 |

The latest period contains 12 fraud cases. Its lower recall accompanied a rise in XGBoost expected calibration error from 0.00029 in the first period to 0.00050 in the last. All natural feature PSI values stayed below the alert cutoff. The raw report includes frozen-threshold false-positive rates, review workloads, Brier scores, and calibration bins for both methods.

Adding twice the validation standard deviation to `V14` pushed its PSI to 3.284 and the mean classical score PSI to 0.291. Both policies’ mean recall fell from 74.67% to 70.13%. Disabling about 20% of routed scores per seed preserved mean recall. Disabling the entire QSVM stage reproduced every XGBoost score and review decision.

## Paired quantum noise

The eight-qubit seed-42 angle map reused 498 routed test rows and all 515 fitted support states. For fidelity $K$ and global depolarization rate $p$, the simulated all-zero probability is $(1-p)K+p/2^8$. Finite-shot runs sample this probability with 128, 512, or 2,048 shots using three fixed simulator seeds. [Depolarizing channel definition](https://qiskit.github.io/qiskit-aer/stubs/qiskit_aer.noise.depolarizing_error.html)

| Setting | Kernel RMSE vs ideal | Mean review flips | Full-test fraud recall |
| --- | ---: | ---: | ---: |
| Ideal | 0.0000 | 0.0 | 74.67% |
| 128 shots, zero depolarization | 0.0195 | 4.7 | 75.56% |
| 512 shots, zero depolarization | 0.0098 | 1.3 | 75.11% |
| 2,048 shots, zero depolarization | 0.0049 | 1.0 | 76.00% |
| 128 shots, 15% depolarization | 0.1456 | 7.3 | 74.22% |
| 2,048 shots, 15% depolarization | 0.1416 | 1.7 | 75.56% |

Additional shots reduced sampling error. Global noise bias remained near 0.14 RMSE at 15% depolarization. Each scenario reused the same held-out test set, so changes of a few decisions are sensitive to individual cases. **Published runs → Diagnostics → Noise** shows all finite-shot combinations. Matching the full paired run on hardware would require 256,470 overlaps before shots and about 32.8 million measurements at 128 shots. Hardware execution and hardware-specific noise remain unmeasured.

## PaySim scale and dataset access

The PaySim archive contains 6,362,620 synthetic mobile-money transactions and 8,213 fraud cases. XGBoost trained on 250,000 rows sampled from the chronological training split. It used transaction type and log amount. The model achieved 0.2205 AP and 20.29% recall at 0.07865% FPR on 1,293,523 held-out transactions, using the validation threshold. [PaySim data card](https://www.kaggle.com/datasets/ealaxi/paysim1)

| Distinct held-out transactions | Median scoring time | Approximate throughput |
| --- | ---: | ---: |
| 10,000 | 0.0068 s | 1.47 million/s |
| 100,000 | 0.0643 s | 1.56 million/s |
| 1,000,000 | 0.6431 s | 1.56 million/s |

The benchmark used three warmed runs per workload on Apple Silicon, two XGBoost threads, and 8,192-row batches. Peak RSS for the full PaySim process was about 579 MiB on the first run. Scoring times cover feature construction and XGBoost inference on resident records. Account identifiers, balances, fraud flags, and the timestamp were excluded from the features.

Kaggle returned HTTP 403 for the IEEE-CIS file download. The local reduction runner was verified using synthetic join fixtures. A measured IEEE-CIS result needs approved copies of `train_transaction.csv` and `train_identity.csv`. [Kaggle data access](https://www.kaggle.com/c/ieee-fraud-detection/data?select=train_transaction.csv)

```bash
python -m needlecast_ml.cli run-ieee-reduction \
  datasets/train_transaction.csv.zip datasets/train_identity.csv.zip \
  --output artifacts/m10-ieee-reduction-v1.json
```

## Related docs

- [Design reference](../experiment-protocol.md)
- [Quality gates](quality-gates.md)
- [Dependency map](dependency-map.md)
