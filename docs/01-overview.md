# Project status

Needlecast is a hybrid fraud-detection research project. The classical screen handles every sample and routes eligible cases for a bounded second opinion. The M00 scaffold demonstrates the HTTP and UI contracts on seeded placeholders.

| Component | Status | Evidence or next milestone |
| --- | --- | --- |
| Chronological splits, leakage guards, metrics, cost and band utilities, NumPy angle kernel | Implemented | Base ML unit tests |
| Seeded sample artifacts, API, jobs, dashboard, Compose, and CI definitions | Scaffolded (stub) | [M00](roadmap/M00-foundation.md) and its quality gates |
| ULB dataset ingestion and frozen chronological splits | Implemented and verified | [M01 dataset report](data-and-models.md#verified-ulb-release-and-splits) |
| Two full-data and seven matched classical baselines on ULB | Measured offline | [M02 matched baselines](roadmap/M02-classical-baselines.md#matched-classical-comparison) |
| Train-only ULB feature reduction and ordered angle scaling | Measured offline | [M03 reducer sweep](roadmap/M03-feature-reduction.md#matched-ulb-results) |
| Exact-simulation QSVM and matched kernel comparison | Measured offline | [M04 kernel results](roadmap/M04-qsvm-core.md#matched-ulb-kernel-comparison) |
| Ideal circuit and kernel diagnostics | Measured offline | [M05 ULB results](roadmap/M05-quantum-diagnostics.md#ulb-diagnostics-results) |
| HQNN and matched classical neural network | Measured offline | [M06 ULB results](model-training.md#m06--compare-the-hqnn-and-classical-neural-network) |
| XGBoost and QSVM cascade | Measured offline | [M07 ULB results](model-training.md#m07-held-out-results) |
| Artifact-backed inference and durable run and job metadata | Implemented | [M08 serving](roadmap/M08-serving.md) |
| Artifact-backed dashboard and live scoring traces | Implemented | [M09 verification](serving-and-deployment.md#m09-dashboard-verification) |
| ULB robustness and PaySim scale | Measured offline | [M10 results](roadmap/M10-robustness-and-scale.md#ulb-drift-and-outages) |
| Controlled release and rollout checks | Local candidate verified | [M11 release record](release.md#local-release-evidence) |

For usage, see the [developer guide](21-developer-guide.md) and the [placeholder data policy](stub-data-policy.md).
