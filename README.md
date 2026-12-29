# Needlecast

Hybrid quantum–classical credit card fraud detection

Needlecast is a research project that tests whether a quantum model can improve fraud decisions on transactions a classical model finds difficult to classify. A classical model screens every transaction. A quantum support vector machine (QSVM) re-scores only the cases inside an uncertainty band. A cost-based policy then decides which transactions to flag for review.

**Project stage — Local release candidate.** Needlecast serves validated ULB scoring and published benchmark results through FastAPI and Next.js. [First ULB benchmark](docs/ulb-benchmark.md) · [Model training and results](docs/model-training.md) · [Release notes](docs/release.md)

## Quick start

Use Python 3.11–3.13 and Node.js 22 or newer.

```bash
make setup
make sample-artifacts
make dev
```

Open [the dashboard](http://127.0.0.1:3000) or [the API documentation](http://127.0.0.1:8000/docs). Run `make setup-integrations` to add ECharts and the optional browser and contract tools. See the [developer guide](docs/21-developer-guide.md) for local checks and Compose commands.

## Contents

- [Scoring any uploaded file](#scoring-any-uploaded-file)
- [Problem and scope](#problem-and-scope)
- [Proposed architecture](#proposed-architecture)
- [End-to-end workflow](#end-to-end-workflow)
- [Datasets and feature engineering](#datasets-and-feature-engineering)
- [Classical machine learning](#classical-machine-learning)
- [Quantum machine learning](#quantum-machine-learning)
- [Routing, cost and explainability](#routing-cost-and-explainability)
- [Evaluation plan](#evaluation-plan)
- [First ULB benchmark results](#first-ulb-benchmark-results)
- [Experiments performed](#experiments-performed)
- [Next benchmarks](#next-benchmarks)
- [API and dashboard](#api-and-dashboard)
- [Standards and compliance](#standards-and-compliance)
- [Technology stack](#technology-stack)
- [Development and deployment](#development-and-deployment)
- [Implementation roadmap](docs/roadmap/README.md)
- [Research references](#research-references)
- [License](#license)

## Scoring any uploaded file

The Scoring page works out what an uploaded CSV is from its whole set of columns, then uses only a model trained for that kind of file. Models decide. The language model only explains.

| Upload | What happens |
| --- | --- |
| ULB (`V1`–`V28`, `Amount`) | **Batch review** runs the XGBoost and QSVM cascade. |
| IEEE-CIS transactions | **Other datasets** scores them with a separate XGBoost model. |
| IEEE-CIS identity only, PaySim | Recognized and not scored. |
| Anything else | Not scored. **Ask AI what this file is** describes it from its column names. |

An IEEE-CIS file is never passed to the ULB model, although both have columns named `V1`–`V28` with different meanings.

### Filling in missing information

- Names that differ only in case or punctuation (`v1`, `V_1`) are matched and listed.
- You can choose which column holds the amount, and type the amount for a row that lacks it.
- A ULB row missing a `V` value is skipped and listed for manual review. These anonymized values are never invented.
- An IEEE-CIS file must carry at least 90% of the model's total split gain. Otherwise the page names the columns to add and returns no score. A single row with too few values is also refused.

The batch upload needs live mode with an active ULB run. **Other datasets** needs only the API, with no database.

### IEEE-CIS results

The latest 20% of transactions by time are held out: 118,108 rows with 4,064 frauds. Thresholds allow a 1% false-positive rate on validation data.

| Held-out measure | Frauds caught | Recall | Precision | Average precision |
| --- | ---: | ---: | ---: | ---: |
| XGBoost, both tables | 1,900 | 46.8% | 54.4% | 0.510 |
| XGBoost, transaction file only | 1,795 | 44.2% | 55.8% | 0.500 |
| XGBoost + QSVM, seeds 42–44 | 1,900 | 46.8% | 54.4% | 0.510 |

**The QSVM added nothing on IEEE-CIS.** It re-scored a narrow uncertain band (3.9% of test rows) from eight principal components, and validation gave its score zero weight in every seed. IEEE-CIS uploads are therefore scored by XGBoost alone.

Accuracy falls quickly as columns disappear. With only the strongest columns that hold 90% of split gain, recall is 31.8%, so treat a partial file with care. Full figures are in [`report.json`](ml/artifacts/ieee/report.json).

### Reproduce the IEEE-CIS model

Download `train_transaction.csv` and `train_identity.csv` from [Kaggle](https://www.kaggle.com/c/ieee-fraud-detection/data) into `datasets/ieee/`. The second directory receives per-row scores and a 30-row sample to upload. Do not commit either.

```bash
PYTHONPATH=ml/src .venv/bin/python scripts/train_ieee.py datasets/ieee datasets/ieee-scores
PYTHONPATH=.:ml/src .venv/bin/python scripts/export_review_curves.py scores IEEE-CIS datasets/ieee-scores/seed-*.csv \
  --max-budget 6000 --step 25 --output frontend/src/content/review-curves-ieee.json
```

### Turn on the AI explanations

Copy `.env.example` to `.env`, then set these two lines. `.env` is ignored by Git.

```
LLM_MODEL=google_genai:gemini-3.8-flash
LLM_API_KEY=your-key
```

Without a key, verdicts come from fixed rules and unknown files get a standard message. The file check sends column names only.

## Problem and scope

Fraud is rare in the primary dataset. ULB Credit Card Fraud contains 492 fraudulent transactions out of 284,807, about 0.17%. A classifier that labels every transaction legitimate would achieve about **99.83% accuracy while catching zero frauds**. Needlecast therefore evaluates fraud recall, false alerts, and expected cost at specific operating points. [Dataset benchmark](https://github.com/amazon-science/fraud-dataset-benchmark)

The system is designed to surface cases for analyst review. Its central question is whether routing a small fraction of cases to a second model catches more fraud or reduces expected loss enough to justify the extra computation. Strong classical models provide the comparison. Automated payment declines and primary handling of card credentials are outside the project scope.

## Proposed architecture

![Proposed Needlecast architecture showing live scoring, offline model publication, PostgreSQL metadata, and artifact storage](docs/diagrams/img/D02-layered-architecture.svg)

*The API uses one validated model bundle per request. The classical screen scores every transaction and sends cases in the uncertainty band to the QSVM. A timeout or error sends the case back to the classical policy.*

| Stage | Responsibility | Output |
| --- | --- | --- |
| Data intake | Validate event times, labels, and which features were available when each transaction occurred. | Dataset version and chronological splits |
| Preprocessing | Fit imputers, encoders, scalers, and candidate feature reducers on training data. | Versioned features and circuit angles |
| Classical screening | Produce the first calibrated fraud score and determine eligibility for re-scoring. | Classical score and routing decision |
| Quantum re-scoring | Use a fitted QSVM to score eligible cases within a time budget. Evaluate a hybrid quantum neural network separately. | Quantum score or a recorded reason it is unavailable |
| Decision | Combine available scores or use the validated classical policy. Apply a threshold and record how the decision was made. | Review decision and scoring trace |
| Serving | Load an approved model bundle and publish scores, metrics, and diagnostics to the dashboard. | Versioned API responses |

## End-to-end workflow

![Offline workflow showing chronological splits, parallel model training, policy selection and freeze, held-out evaluation, and bundle validation before activation](docs/diagrams/img/D03-end-to-end-workflow.svg)

1. **Prepare.** Record dataset versions and checksums, audit for leakage, and reserve the most recent eligible period for testing.
2. **Model.** Fit classical baselines, then run the quantum comparisons using matched features and training samples.
3. **Combine.** Calibrate scores, select the uncertainty band, fit the score combiner on predictions from models that never saw the scored rows, and set the decision policy on validation data.
4. **Publish.** Evaluate the frozen pipeline on the held-out period. Package fitted transforms, model versions, thresholds, metrics, and circuit diagnostics together. Validate a complete bundle before activating it.

## Datasets and feature engineering

| Dataset or resource | Use in Needlecast |
| --- | --- |
| [ULB Credit Card Fraud](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) | Primary quantum–classical benchmark. The 28 anonymized features have already undergone principal component analysis (PCA). Time and amount are separate inputs. [Dataset benchmark](https://github.com/amazon-science/fraud-dataset-benchmark) |
| [IEEE-CIS Fraud](https://www.kaggle.com/c/ieee-fraud-detection) | Second detection benchmark, with [its own model](#ieee-cis-results) on richer transaction and identity data. The benchmark describes 590,540 labelled transactions with about 3.5% fraud. [Dataset benchmark](https://github.com/amazon-science/fraud-dataset-benchmark) |
| [PaySim](https://www.kaggle.com/datasets/ealaxi/paysim1) | Synthetic mobile-money benchmark with a completed XGBoost batch baseline. End-to-end serving load tests are next. |
| [Sparkov](https://github.com/namebrandon/Sparkov_Data_Generation) | Optional synthetic dataset for later throughput and memory tests. |
| [Bank Account Fraud](https://github.com/feedzai/bank-account-fraud) | Future generalization study in a separate fraud domain. |
| [Amazon Fraud Dataset Benchmark](https://github.com/amazon-science/fraud-dataset-benchmark) | Reference loaders and dataset metadata. Needlecast defines and records its own evaluation splits. |

![Chronological data split showing training-only preprocessing and untouched test prevalence](docs/diagrams/img/D05-temporal-data-splits.svg)

The [ULB preparation guide](docs/data-and-models.md#prepare-the-ulb-benchmark) shows how to reproduce the frozen train, validation, and test splits and lists the verified counts and fraud rates.

Features must be available at decision time. Exclude information derived from later chargebacks, investigation outcomes, or post-transaction balances. Fit preprocessing and any resampling inside training folds. Keep validation and test sets at their original fraud prevalence. Record data access terms and keep raw transactions and credentials outside version control.

Compare **PCA**, **mutual-information feature selection**, and an **autoencoder** on validation. The initial circuit design targets 4–10 ordered features. Scale each feature to a rotation angle in `[0, π]` using training bounds and record how often later inputs exceed those bounds.

The first [ULB reducer sweep](docs/roadmap/M03-feature-reduction.md#matched-ulb-results) selected eight PCA components for the next quantum comparison.

![Feature reduction and scaling from transaction data to one input angle per qubit](docs/diagrams/img/D07-features-to-qubits.svg)

## Classical machine learning

| Model | Why it is included |
| --- | --- |
| **XGBoost** | Primary full-stream scorer and a strong baseline in both matched and full-data runs. |
| **Logistic regression** | Interpretable baseline. A separately fitted logistic model combines stage scores in the proposed cascade. |
| **RBF-SVM and random Fourier features** | Matched comparisons for testing whether classical similarities explain the quantum kernel's behavior. |
| **Random forest and multilayer perceptron** | Tree and neural baselines that cover different modeling approaches. |
| **Isolation Forest** | Optional anomaly-scoring comparison when the availability or reliability of labels differs. |

Tune and calibrate models using chronological validation. Compare class weighting and training-only sampling. Report a full-data classical baseline separately from matched runs so the evaluation captures both scientific comparability and the best practical classical screen.

## Quantum machine learning

### Quantum support vector machine

The QSVM encodes each reduced feature vector into a quantum state using a **feature map**. A **fidelity kernel** measures similarity as the squared magnitude of the overlap between two encoded states. The resulting matrix is used by a support vector classifier. A one-class variant learns from presumed legitimate examples. [scikit-learn SVM guide](https://scikit-learn.org/stable/modules/svm.html)

![QSVM pipeline showing feature encoding, cached statevectors, and supervised or one-class classification](docs/diagrams/img/D09-qsvm-pipeline.svg)

The simulator-first plan compares **angle, ZZ-style, and IQP-style feature maps**. Encode each training example once where possible, cache compatible states, and compute overlaps in batches. Tune feature-map bandwidth on validation to test whether scaling the angles improves useful similarity differences. At inference, compute similarities using the fitted model's required training references or support vectors.

An exact kernel matrix for $n$ training examples has $n^2$ entries, and adding a qubit doubles the size of a dense statevector. The initial experiments therefore use small circuits and matched subsets, with separate measurements of runtime and peak memory before increasing either size.

### Hybrid quantum neural network

The **HQNN** is an offline comparison model. The first experiment uses a classical encoder, a four-qubit circuit with two trainable layers, and a classical classifier head. The matched multilayer perceptron achieved higher mean average precision and fraud recall with both weighted binary cross-entropy and weighted focal loss. [M06 protocol and results](docs/model-training.md#m06--compare-the-hqnn-and-classical-neural-network)

### Quantum diagnostics

The [ULB diagnostics](docs/roadmap/M05-quantum-diagnostics.md#ulb-diagnostics-results) report kernel concentration, label alignment, and compiled overlap circuit costs on a synthetic line target.

| What can go wrong | What to measure |
| --- | --- |
| **Kernel concentration** | Inspect similarity matrices, off-diagonal variance, and alignment between similarity and fraud labels. Compare with tuned classical kernels. |
| **Weak training gradients** | Measure HQNN gradient variance across initializations, circuit widths, and depths. |
| **Noise and finite measurements** | Compare ideal simulation with noisy and finite-shot runs. Record score variation, circuit depth, and two-qubit gate counts. |
| **Compute overhead** | Measure kernel construction time, peak memory, and end-to-end re-scoring time. An optional small hardware experiment can show how device and queue conditions affect the results. |

## Routing, cost and explainability

![Uncertainty band routing with classical bypass, bounded quantum re-scoring, and fallback](docs/diagrams/img/D04-cascade-routing.svg)

A calibrated classical score inside the inclusive validation-selected interval enters the quantum stage. Validation chooses the interval and thresholds under review and false-positive limits.

If the quantum model returns a score on time, a logistic combiner uses both stages. A timeout or unavailable second score triggers the separately validated XGBoost-only policy. The illustrative cost model uses transaction exposure for each missed fraud and review cost plus customer friction for each false alert.

The scoring trace records the model versions, scores, route, threshold, decision, and any fallback reason. The proposed analyst interface uses **SHAP** contributions for compatible classical models and similarities to authorized, de-identified support examples when the QSVM provides a score. These provide evidence for human review. [SHAP documentation](https://shap.readthedocs.io/en/latest/)

## Evaluation plan

1. **Run matched comparisons.** Use the same features, training rows, chronological splits, and evaluation rows across quantum and classical alternatives. The initial matched training budget is 1,000–3,000 examples where feasible. Record the number of fraud cases and repeat across at least five seeds.
2. **Test the whole pipeline.** Compare the cascade against the full-data classical screen. Run ablations that remove quantum re-scoring and vary the band, feature reducer, or circuit settings.
3. **Report uncertainty and limitations.** Publish per-seed results, summary statistics, and paired time-block intervals where the data supports them. Run drift checks on later windows. Report regressions, ties, and inconclusive comparisons.

| Measure | Question answered |
| --- | --- |
| **Precision–recall performance** | How well does the model rank fraud when positives are rare? Report average precision and the precision–recall curve. |
| **Recall at a fixed false-positive rate** | How much fraud can the detector catch under a comparable false-alert budget? |
| **F1 and Matthews correlation coefficient** | How do thresholded classification results compare at the chosen operating point? |
| **Expected cost and workload** | How much estimated loss and review effort does each policy produce? |
| **Latency, memory, and routing** | What does the second stage cost operationally, how much traffic reaches it, and how often does fallback occur? |

## First ULB benchmark results

We evaluated **56,962 held-out transactions** with **75 fraud cases** across seeds 42–46. The hybrid slightly improved average precision. At equal review workload, both policies caught the same **56 of 75 frauds** in every seed. XGBoost remains the default scoring policy.

| Held-out metric | XGBoost alone | Validation-selected XGBoost + QSVM |
| --- | ---: | ---: |
| Mean average precision | 0.7913 | 0.7959 |
| Fraud caught per seed | 56 of 75 | 56 of 75 |
| Fraud recall | 74.67% | 74.67% |
| Mean test false-positive rate | 0.01160% | 0.01195% |
| Mean reviews at frozen thresholds | 62.6 | 62.8 |
| Mean share routed to QSVM | 0.00% | 0.69% |
| Mean illustrative reference cost | ₹3,865.54 | ₹3,872.54 |

Each policy used its own validation-frozen threshold. In a separate replay, each received the same 62 or 63 review slots per seed and selected the same 56 frauds. The [benchmark report](docs/ulb-benchmark.md) includes the dataset splits, per-seed results, cost assumptions and limits. The [training guide](docs/model-training.md) has exact reproduction commands and the confusion matrices.

## Experiments performed

| Experiment | What we found |
| --- | --- |
| **Classical baselines** | Compared full-data XGBoost and logistic regression, plus matched tree, kernel, neural and anomaly models. |
| **Feature reduction** | Tested PCA, mutual information and an autoencoder at four widths. Eight PCA components led validation. |
| **QSVM and classical kernel controls** | The standalone supervised QSVM achieved 0.7365 AP versus 0.7146 for matched RBF-SVM. We also evaluated random Fourier features and a one-class QSVM. |
| **Qiskit diagnostics** | Tested Angle, ZZ and IQP feature maps for kernel concentration and circuit cost. Their eight-qubit transpiled depths were 4, 45 and 386 on the same synthetic layout. |
| **PennyLane HQNN** | The matched classical neural network led on AP and recall at the common false-positive cap with both tested losses. |
| **Cascade, routing and re-ranking** | Tested routing budgets, alternative score blends, below-band disagreement routing and matched classical second-stage controls. The published hybrid and XGBoost tied at equal workload. |
| **Robustness and serving** | Tested drift, finite-shot and simulated noise, complete QSVM outage, API timeout fallback and rollback. Complete outage reproduced XGBoost's decisions. |

See the [experiment record](docs/ulb-benchmark.md#experiments-performed) for settings, outcomes and follow-up details.

## Next benchmarks

- **IEEE-CIS** has a [first measured result](#ieee-cis-results). A stronger quantum comparison, with tuned features and routing, is still open.
- **PaySim** is the synthetic scale benchmark. The completed XGBoost CPU batch run scored one million transactions in 0.6431 seconds median. Next, measure end-to-end API latency under load with a PaySim-specific model and feature schema. [PaySim scale results](docs/roadmap/M10-robustness-and-scale.md#paysim-scale-and-dataset-access)

## API and dashboard

![Serving sequence from score submission to the recorded classical or quantum route](docs/diagrams/img/D21-scoring-sequence.svg)

FastAPI runs on Uvicorn and validates requests with Pydantic. Live scoring loads one checksummed M07 bundle per request. PostgreSQL stores the active run and queued experiment jobs. The activation command validates every asset before switching runs. Sample scoring and diagnostics are available for the demo.

### API endpoints

The local backend runs at `http://127.0.0.1:8000`. Try requests in [Swagger UI](http://127.0.0.1:8000/docs) or inspect the [OpenAPI specification](backend/openapi.json).

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/ieee/score` | Score up to 100 IEEE-CIS rows, or refuse rows with too little information. |
| POST | `/api/assistant/identify` | Describe an unrecognized file from its column names. |
| GET | `/health` | Return the API status and version. |
| POST | `/api/score` | Validate transaction features and return the score, routing decision, and trace for the requested mode. |
| GET | `/api/runs/{id}` | Read approved run metadata and the required feature schema. Use `active` for the current run. |
| GET | `/api/runs/{id}/evidence` | Read measured benchmark, split, transform, and available diagnostics for a published run. |
| GET | `/api/datasets` | Read sample dataset provenance and split statistics. |
| GET | `/api/pipeline/reduction` | Read sample feature-reduction settings. |
| GET | `/api/models/comparison` | Read sample model comparison metrics and curves. |
| GET | `/api/models/ablations` | Read sample results for matched ablation runs. |
| GET | `/api/diagnostics/circuits` | Read sample circuit statistics and diagram links. |
| GET | `/api/diagnostics/kernel` | Read sample quantum kernel matrices and diagnostics. |
| GET | `/api/diagnostics/hqnn` | Read sample hybrid neural network diagnostics. |
| GET | `/api/diagnostics/noise` | Read sample comparisons across noise settings and shot counts. |
| GET | `/api/circuit-assets/{name}` | Download a sample circuit diagram as an SVG. |
| POST | `/api/jobs/run` | Queue an experiment and return HTTP 202 with a job ID and status URL. Live jobs require an authorized operator token. |
| GET | `/api/jobs/{id}` | Retrieve job status, progress, and a result link when available. |

Run `make sample-artifacts` to generate the dataset, reduction, model, and diagnostics fixtures. Those JSON endpoints accept an optional `run_id` query parameter to select the available sample run.

To try a simulated transaction after starting the API, run the following command.

```bash
curl -sS http://127.0.0.1:8000/api/score \
  -H 'Content-Type: application/json' \
  -d '{"feature_schema_id":"sample-v1","transaction":{"amount":42.50},"mode":"stub"}'
```

Use the dashboard’s **Data source** control to choose the sample demo or a published run. Published mode displays ULB benchmark curves, split counts, feature reduction, and available diagnostics. Scoring uses the active run and shows its bundle, decision route, threshold, fallback, and TreeSHAP evidence. Charts have data tables. See the [dashboard verification notes](docs/serving-and-deployment.md#m09-dashboard-verification).

## Standards and compliance

The dashboard page `/compliance` shows how Needlecast lines up with ISO/IEC 23053, 23894, 42001 and 27001, with a risk register, model traceability, analyst review and a security checklist. **Needlecast is not certified and has not been assessed.** All four standards are rated partially implemented, and user accounts, public-endpoint protection and a management system are still missing. [Controls, evidence and roadmap](docs/standards-compliance.md)

## Technology stack

The stack below describes the target implementation. Exact dependency versions and compatibility will be verified when the implementation is in place.

| Layer | Tools and official documentation | Role |
| --- | --- | --- |
| Offline ML | [PennyLane](https://pennylane.ai/) with [Lightning](https://docs.pennylane.ai/projects/lightning/en/stable/), [Qiskit](https://quantum.cloud.ibm.com/docs/en/guides), [scikit-learn](https://scikit-learn.org/stable/), [XGBoost](https://xgboost.readthedocs.io/en/stable/), [PyTorch](https://github.com/pytorch/pytorch), [imbalanced-learn](https://imbalanced-learn.org/stable/), [SHAP](https://shap.readthedocs.io/en/latest/) | Quantum simulation, classical baselines, hybrid neural models, imbalance handling, and explanations. |
| Backend | [FastAPI](https://fastapi.tiangolo.com/), [Pydantic](https://docs.pydantic.dev/latest/), [Uvicorn](https://github.com/Kludex/uvicorn) | API endpoints, schema validation, and serving. |
| Database | [PostgreSQL](https://www.postgresql.org/docs/), [SQLAlchemy 2.x](https://docs.sqlalchemy.org/en/20/), [Alembic](https://alembic.sqlalchemy.org/en/latest/) | Run and job metadata and references to published bundles. SQLAlchemy handles database access, and Alembic manages schema migrations. |
| Large artifact storage | Local `artifacts/` directory, optional [MinIO](https://github.com/minio/minio) Compose service | Store fitted models, kernel matrices, and diagnostic files. MinIO provides an S3-compatible backend. |
| Cache (optional) | [Redis](https://redis.io/docs/latest/) | Cache expensive reads such as kernel heatmaps and support API rate limiting. |
| Frontend | [Next.js App Router](https://nextjs.org/docs/app), [TypeScript](https://www.typescriptlang.org/docs/), [Tailwind CSS](https://tailwindcss.com/docs), [shadcn/ui](https://ui.shadcn.com/) | Build the analyst dashboard and proxy API requests from the same origin. |
| Charts | [Apache ECharts](https://echarts.apache.org/) via [`echarts-for-react`](https://github.com/hustcc/echarts-for-react) | Render kernel heatmaps, PR and ROC curves, and bar charts with one chart library. |
| Tracking and packaging | Optional [MLflow](https://mlflow.org/docs/latest/self-hosting/architecture/backend-store/), [Docker Compose](https://docs.docker.com/compose/) | Track experiments using the same PostgreSQL service as the backend store and run the project’s services locally. |

The planned storage interface keeps file access behind a configurable backend. Published prototype bundles use `artifacts/`. The scaffold reads generated fixtures from `ml/artifacts/sample/`. Production can use an [Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html) or [Google Cloud Storage](https://docs.cloud.google.com/storage/docs/interoperability) backend without changing scoring or training code once the corresponding backend is configured.

## Development and deployment

![Needlecast roadmap showing the foundation scaffold and the completion criteria for the offline prototype, scoring service and dashboard, shadow evaluation, and controlled deployment](docs/diagrams/img/D22-development-roadmap.svg)

| Milestone | Completion criterion |
| --- | --- |
| **Design and foundation** · scaffolded (stub) | Document the design and demonstrate the contracts with placeholder data. |
| **Offline ULB prototype** · complete | Reproduce dataset splits, train baselines, run matched quantum comparisons, and publish versioned results. |
| **Scoring service and dashboard** · implemented | Serve a validated bundle, explore published results, and show scoring traces with timeout and fallback evidence. |
| **Shadow evaluation** · planned | Measure drift, latency, review volume, and cost with no effect on customer-facing decisions. |
| **Controlled deployment** · planned | Verify access controls, audit records, operational limits, and rollback before broader use. |

See the [implementation roadmap](docs/roadmap/README.md), [component status](docs/01-overview.md), and [documentation index](docs/index.md).

## Research references

| Source | What it informs |
| --- | --- |
| [Mixed quantum–classical fraud detection with quantum feature selection](https://arxiv.org/abs/2208.07963) | Earlier use of a hybrid approach for fraud detection. |
| [Unsupervised quantum machine learning for fraud detection](https://arxiv.org/abs/2208.01203) | Motivation for the one-class comparison. |
| [FD4QC technical report](https://arxiv.org/abs/2507.19402) | Prior empirical comparisons of classical and hybrid financial fraud models. |
| [Applications of quantum machine learning for quantitative finance](https://arxiv.org/abs/2405.10119) | Broader financial use cases and evaluation context. |
| [Exponential concentration in quantum kernel methods](https://arxiv.org/abs/2208.11060) | Why a kernel can lose useful differences between encoded samples. |
| [Similarity of bandwidth-tuned quantum and classical kernels](https://arxiv.org/abs/2503.05602) | Why a tuned classical kernel is an essential comparison. |
| [Barren plateaus in quantum neural network training landscapes](https://arxiv.org/abs/1803.11173) | Why the HQNN evaluation includes gradient diagnostics. |
| [Fraud Dataset Benchmark and Applications](https://arxiv.org/abs/2208.14417) | Dataset provenance and fraud benchmark methodology. |
| [Turning the Tables: Biased, Imbalanced, Dynamic Tabular Datasets for ML Evaluation](https://arxiv.org/abs/2211.13358) | Background on the Bank Account Fraud datasets for future robustness testing. |

## License

Needlecast is licensed under the [MIT License](LICENSE).
