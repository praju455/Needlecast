# Needlecast presentation content

Six expanded slide sections in submission-template order, followed by four technical backup slides. The bracketed fields are for the registered team details.

## Slide 1 · Solution outline

### Needlecast

Credit Card Fraud Detection using Quantum Machine Learning

Track 5 · Quantum computing, cryptography, and security · Challenge 07

**Project proposition.** Keep classical screening on the full transaction stream. Spend the quantum compute budget on transactions near the fraud-review boundary, where an additional score could change the decision.

| Template field | Slide text |
| --- | --- |
| Idea | A hybrid fraud-review system that screens every card transaction with XGBoost and sends uncertain scores to a quantum support vector machine (QSVM) for a second opinion. |
| Objective | Test whether selective QSVM re-scoring catches more fraud at the same false-alert budget, and measure the added latency and compute cost. |
| Output | A review recommendation with the stage scores, routing decision, and fallback reason when applicable. |
| Team name | [Registered team name] |
| Number | [Registered team number] |
| Team leader name | [Registered team leader name] |

**Benchmark:** ULB Credit Card Fraud Detection. **Primary comparison:** the hybrid cascade versus a full-data XGBoost screen. **Success:** higher fraud recall at a comparable false-alert rate, with the added cost and latency measured on the same evaluation window.

## Slide 2 · Idea, prototype, and use cases

### Give uncertain transactions a second opinion

- **The fraud imbalance.** ULB contains 284,807 transactions and just 492 fraud cases, about 0.172%. A rule that clears every transaction achieves 99.83% accuracy while catching zero frauds. The benchmark has 28 anonymized principal components plus Time and Amount.
- **The hybrid approach.** XGBoost assigns every transaction a fraud score. A validation-selected uncertainty band identifies which scores go to the QSVM. The QSVM uses similarity between quantum-encoded transactions to generate a second score.
- **The analyst’s view.** FastAPI and the dashboard demonstrate stage scores, the route taken, the decision threshold, and the review recommendation using seeded placeholder data. The [offline training guide](../model-training.md) records the measured ULB comparisons.
- **Where it helps.** Analysts can replay ambiguous cases, prioritize review queues, and compare policy decisions before a shadow pilot. In shadow mode, the existing payment decision process stays in control.

![ULB dataset with 284,315 legitimate transactions, 492 fraud cases, and an all-clear rule achieving 99.83 percent accuracy with zero frauds caught](../diagrams/img/P01-fraud-imbalance.svg)

*Published dataset counts and a hypothetical all-clear rule.* [ULB dataset](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) · [Needlecast data plan](../data-and-models.md)

### The problem from an analyst’s perspective

| Challenge | What the system must handle |
| --- | --- |
| Missed fraud | A legitimate recommendation on a fraudulent transaction means the fraud-review team may lose the chance to investigate it. Measure fraud recall and the transaction exposure of missed cases. |
| False alerts | Legitimate payments can flood manual review. Measure false positives and alerts per 1,000 transactions so the review burden is visible alongside recall. |
| Borderline scores | Transactions near the decision boundary have the most potential to change decision after a second score. Learn and test the routing band on validation data. |
| Unverifiable recommendations | Record which stage ran, the scores used, the applicable threshold, and any fallback reason so analysts can reconstruct the result. |

### Product use cases

1. **Review queue prioritization.** Ingest a transaction and surface review recommendations with traceable evidence for an analyst. The proposal supports human review while the issuer’s payment-decision system stays in control.
2. **Historical replay.** Run the same labeled transactions through a classical-only policy and the hybrid policy. Compare which frauds each catches and how many extra legitimate cases enter review.
3. **Policy evaluation before a rollout.** Replay multiple routing widths and thresholds. Compare alert volume, timeouts, and latency before connecting the system to an approved shadow stream.

**Prototype scope.** The current Scoring page shows deterministic input-to-route behavior. The offline ULB benchmark has measured classical baselines, a supervised QSVM, and circuit diagnostics. The calibrated combiner and artifact-backed scoring path are planned.

## Slide 3 · Technology, dependencies, and showstoppers

### Simulator-first development with a bounded serving path

| Layer | Tools and purpose |
| --- | --- |
| Data and classical ML | Python, NumPy, and scikit-learn support preprocessing and evaluation. The train-only comparison covered PCA, mutual-information selection, and an autoencoder. Full-data XGBoost is the baseline for the planned full-stream screen. |
| Quantum ML | The fitted QSVM uses eight ordered PCA angles and an exact NumPy simulator. IBM Qiskit compiles the overlap circuits for offline diagnostics. PennyLane Lightning supports the planned trainable quantum model. |
| API and analyst dashboard | FastAPI, Pydantic, and Uvicorn validate and serve requests. Next.js and TypeScript display scoring and diagnostics. Apache ECharts is an optional integration for curves and heatmaps. |
| Packaging and serving | Docker Compose defines the services. The scaffold reads local fixtures. Planned serving uses versioned, validated bundles and PostgreSQL for run and job metadata. |

| Dependency or showstopper | Mitigation |
| --- | --- |
| Too few fraud cases or data leakage | Obtain the approved ULB release, freeze chronological splits, check positive counts, and fit transformations on training rows. Retain natural prevalence in validation and test. |
| Quantum kernel cost | An exact kernel over n training rows contains n² entries, and each extra qubit doubles a dense statevector. Use matched subsets, batch overlaps, cache fitted states, and profile build time and memory. |
| Weak kernel signal or slow response | Inspect off-diagonal kernel variance and label alignment. Compare against strong classical kernels. Keep the validated classical policy available on timeout or failure. |

### Technical choices that keep the build feasible

| Decision | Reason and verification |
| --- | --- |
| Use ULB first | Time and Amount accompany 28 anonymized principal components. Time defines the verified chronological splits and Class supplies the fraud label. The data milestone records the CSV checksum and fraud prevalence by window. |
| Separate full-stream and normalized quantum inputs | Evaluate a full-data XGBoost screen for operational performance. Use the same reduced, ordered inputs for the quantum model and matched classical-kernel controls so the comparison isolates the kernel. |
| Select QSVM as the primary quantum method | A fidelity kernel produces an inspectable similarity matrix for an SVM. Compare angle, ZZ-style, and IQP-style feature maps on validation. The optional PyTorch hybrid neural model is an offline comparison. |
| Keep training outside the API | Separate offline model fitting from online scoring. A release bundle binds model files, fitted transformations, feature order, decision policy, and validation artifacts to the same version. |
| Gate online quantum work | Accept a second score within the request’s time budget. On an unavailable result, keep the classical score and expose the reason in the trace. Hardware experiments are optional after simulator results. |

**Critical dependencies:** approved data, splits with enough fraud examples, repeatable kernel builds within memory limits, and a classical fallback that meets the serving budget. The planned device work can follow the first simulator-based benchmark.

[Full technology stack](../../README.md#technology-stack) · [Serving and deployment](../serving-and-deployment.md)

## Slide 4 · Novelty, market analysis, and revenue model

### Measure what the quantum stage adds

| Topic | Slide text |
| --- | --- |
| Technical novelty | Apply quantum computation to the ambiguous subset. Test the total cascade against full-data XGBoost and compare the QSVM with tuned RBF-SVM and random Fourier features on identical reduced inputs and training rows. |
| Target users and buyers | Fraud analysts at card issuers, payment processors, and fintech platforms review ambiguous transactions. Risk operations teams would evaluate the integration, alert volume, audit trail, and response time before sponsoring a pilot. |
| Current alternatives | Existing fraud rules, classical scoring models, and human review are the operational comparison. A shadow pilot measures disagreements with the existing engine and verifies that fraud reviewers can use the score trace. |
| Revenue hypothesis | Begin with a paid shadow-mode evaluation and integration pilot. Offer a usage-based scoring API for hosted use or an annual software and support agreement for private deployment if the pilot meets agreed operating targets. |

### How impact would be measured

**Estimated loss = missed-fraud exposure + false-alert review cost + estimated customer friction.** Compare policies on the same held-out transactions and at the same review budget. Report the estimated loss in INR alongside fraud recall, false alerts, the share sent to the QSVM, and p95 scoring latency. Recalculate estimated loss under different fee and friction assumptions. [Evaluation and cost model](../experiment-protocol.md#choose-an-operating-point)

### Market analysis by customer segment

| Segment | Need and initial use |
| --- | --- |
| Card issuers and banks | Fraud analysts need auditable recommendations for ambiguous card payments. A private deployment pilot can run a retrospective comparison on approved data and preserve the existing review process. |
| Payment processors | Risk engineers need predictable response times across high transaction volumes. Begin with shadow scoring on a sampled stream and report the routing share, timeout rate, and p95 latency. |
| Fintech platforms | Small risk teams need to focus limited reviewer time. An initial integration can replay past cases and measure fraud caught under a fixed review capacity. |

### Proposed path from pilot to revenue

1. **Paid evaluation.** Define the customer’s baseline, alert capacity, allowable latency, and access controls. Start with historical replay and deliver a comparative performance and operating-cost report.
2. **Shadow-mode integration.** Connect to an approved stream. Record disagreements, confirmed outcomes, alert volume, and timeliness while the incumbent system continues making payment decisions.
3. **Hosted usage or private licensing.** If the pilot meets its agreed targets, offer a usage-based API or an annual private deployment and support agreement. Usage plans can account for the number of transactions screened and the share routed to the higher-compute quantum stage.

**Commercial acceptance test.** At the customer’s agreed alert capacity, any gain in fraud caught must justify the added serving cost and fit within the latency budget. Treat pricing and adoption as hypotheses until reviewed with prospective users.

## Slide 5 · Prototype process flow

### Offline training produces a validated bundle

1. Sort ULB by transaction time and freeze chronological training, validation, and test windows.
2. Fit transformations and models on training data. Select calibration, the uncertainty band, and review thresholds on validation.
3. Assess the frozen policy on the held-out period. Publish the compatible models, transformations, policy, and diagnostics together as a validated bundle.

### Online scoring routes each transaction

1. Validate the request, apply the fitted transformations, and get a calibrated XGBoost risk score.
2. **Inside the band:** Encode the reduced features as rotation angles. The QSVM compares the encoded state with fitted training references and produces a second score. A calibrated logistic model combines both scores.
3. **Outside the band or on timeout:** Use the validated classical policy and record the bypass or fallback reason.
4. Apply the cost-based threshold and record the review decision, scores, route, and model versions.

![Two-lane process diagram showing offline training and validation publishing a model bundle, and online routing across classical screening, QSVM re-scoring, bypass, timeout, and review](../diagrams/img/P02-hybrid-scoring-flow.svg)

*Proposed scoring path. The current demo simulates the branching and decision trace.* [Scoring contract](../serving-and-deployment.md#scoring-contract) · [Full architecture](../diagrams/img/D02-layered-architecture.svg)

### Three paths through the scoring policy

| Branch | What happens | What the trace records |
| --- | --- | --- |
| Classical bypass | A score outside the uncertainty band goes directly to the classical decision policy. A high score can still be flagged for review. | Classical score, threshold, decision, and that quantum scoring was skipped. |
| In-band re-score | The QSVM receives the reduced features, computes similarities to the fitted reference states, and returns a second score. The proposed logistic combiner determines the final score. | Classical and quantum scores, final score, threshold, decision, and model versions. |
| In-band timeout | The QSVM misses its deadline or returns an unavailable result. The system uses the separately validated classical fallback. | Quantum score unavailable, fallback reason, classical score, and resulting decision. |

**Routing band and decision threshold.** The band decides whether to run the QSVM. The review threshold determines whether to flag the transaction after scoring is complete. Both are selected and frozen on validation before the final evaluation.

### Concrete example from the current demo

The placeholder uncertainty band is **0.35–0.65** and the placeholder review threshold is **0.60**.

| Synthetic input | Classical score | Quantum score | Final score | Review outcome |
| --- | --- | --- | --- | --- |
| Amount 0 | 0.782046 | Skipped | 0.782046 | Review via the classical bypass |
| Amount 4 | 0.389626 | 0.922381 | 0.656003 | Review via the simulated second stage |

The demo averages the two values when both stages return a score. The amount-4 example starts below the review threshold and ends above it after averaging. These are verified placeholder traces. The planned model will learn the combining rule from out-of-fold training predictions and report its results on held-out ULB transactions.

## Slide 6 · Team details

| Template field | Slide text |
| --- | --- |
| Team leader name | [Registered team leader name] |
| Member 1 name | [Registered member 1 name] |
| Member 2 name | [Registered member 2 name] |
| Member 3 name | [Registered member 3 name] |
| Phone number | [Team leader’s registered phone number] |
| Email ID | [Team leader’s registered email address] |

## Backup A · Evaluation and comparative report

### Compare fraud detection at a fixed alert budget

| Comparison | What it tests |
| --- | --- |
| Full-data XGBoost vs. the full cascade and the cascade with QSVM routing disabled | Whether the quantum stage improves the outcome across the complete transaction stream, including bypasses and fallbacks. |
| QSVM vs. XGBoost, RBF-SVM, and random Fourier features on matched data | Whether a quantum kernel improves discrimination when both approaches receive the same reduced features and training rows. |
| Narrower and wider uncertainty bands | How fraud recall and latency change as more transactions are sent for quantum re-scoring. |

- **Controlled evaluation.** Fit transformations within chronological training folds, use out-of-fold scores to fit the combiner, and freeze operating thresholds before opening the held-out test window. Start with 1,000–3,000 matched training rows where feasible. Report the positive count and repeat across at least five seeds.
- **Performance measures.** Report average precision and the precision–recall curve, recall at a fixed false-positive rate, F1 and MCC at the frozen threshold, estimated loss, and review volume. Report p50, p95, and p99 latency, peak memory, routing share, and fallback rate.
- **Report limitations.** Record splits, seeds, software, and hardware with each run. Include ties and regressions. ULB covers two days. Longer windows or later datasets are needed to measure sustained drift.

![Offline workflow from chronological splits and matched model training through frozen policy, held-out evaluation, and bundle checks](../diagrams/img/D03-end-to-end-workflow.svg)

*Planned evaluation workflow. The dashboard currently displays placeholder comparison results.* [Evaluation protocol](../experiment-protocol.md)

### How to interpret the results

| Measure | What it answers |
| --- | --- |
| Recall at a fixed false-positive rate | At a comparable rate of wrongly flagged legitimate payments, what share of known fraud cases does each policy catch? |
| Average precision and precision–recall curve | How well does each model rank fraud across alert cutoffs on the same imbalanced test data? |
| Expected loss and review volume | Do the changes in missed fraud and false alerts justify the workload and cost? Report counts and the assumptions alongside the estimated loss. |
| End-to-end p95 latency and routed share | How long do the slower requests take, and how often is quantum compute required? Report fallback rates and separate kernel build cost from per-transaction serving time. |

**Favorable result:** greater recall at the agreed false-positive rate, or lower estimated loss at comparable workload, with the observed latency and compute within budget. Report an inconclusive result or a classical-only win when that is what the held-out data shows.

## Backup B · QSVM and circuit diagnostics

### Inspect the circuit and the kernel behind the second score

- **Encoding.** Each wire in the sketch is a qubit. Its rotation uses one ordered feature angle. The QSVM kernel measures the squared overlap between two encoded states, giving the classifier a measure of similarity between transactions.
- **Circuit resources.** Publish the raw and transpiled circuits, depth, total gates, and two-qubit gate counts for the configuration actually evaluated.
- **Kernel behavior.** Use a class-sorted heatmap and off-diagonal variance to check whether distinct transactions receive nearly identical similarity values. Compare similarity-label alignment with tuned classical kernels on the same rows.
- **Sensitivity.** Compare angle, ZZ-style, and IQP-style encoding. Vary bandwidth and circuit width. Compare exact simulation with finite-shot and noisy runs to measure score variation and compute cost.

![Illustrative four-qubit angle embedding and the planned circuit, kernel, noise, and shot diagnostics](../diagrams/img/P03-circuit-diagnostics-plan.svg)

*Illustrative four-qubit circuit sketch.* [QSVM pipeline](../diagrams/img/D09-qsvm-pipeline.svg) · [Diagnostics milestone](../roadmap/M05-quantum-diagnostics.md)

### What a usable kernel must demonstrate

- **Validity.** The training kernel is finite, symmetric, and close to one on the diagonal. Recreating the kernel from the same circuit and fitted data should reproduce its values within the chosen numerical tolerance.
- **Consistent serving order.** At test time, compute similarities from each new transaction to the fitted training references in exactly the order used during training. Key cached results by feature order, transform version, and circuit configuration.
- **Measurable value.** Compare class structure and alignment with classical kernels on the same reduced inputs. Report how discrimination, memory, and runtime change as the circuit gains qubits or layers.

## Backup C · Prototype demo and deliverables

### What the current prototype demonstrates

| View | Evidence visible today |
| --- | --- |
| Scoring | A structured request returns a stage-by-stage explanation. The synthetic cases in [Slide 5](#concrete-example-from-the-current-demo) exercise the bypass and re-score branches. |
| Model Comparison | Seeded fixtures demonstrate the layout for side-by-side precision–recall curves and operating metrics. |
| Diagnostics | Placeholder fixtures demonstrate the dashboard layout. Offline ULB runs have produced exact kernel measurements and raw and transpiled circuit exports. |

| Deliverable | Current evidence | Evidence planned for submission |
| --- | --- | --- |
| Working hybrid code | API and dashboard scaffold, deterministic scoring trace, and offline fitted QSVM | Trained ULB models connected to the scoring API through a validated bundle |
| Comparative performance report | Measured classical and QSVM held-out metrics, per-seed results, and offline cost scenarios | Cascade comparison against full-data XGBoost, with operating cost and latency |
| Visual circuit diagnostics | Raw and transpiled circuits, class-sorted kernel heatmaps, and alignment measurements | Finite-shot and noise sensitivity |
| Deployment roadmap | Documented milestones and release gates | Verified fallback and rollback followed by a shadow-mode scoring pilot |

[Scoring contract](../serving-and-deployment.md#scoring-contract) · [Placeholder data policy](../stub-data-policy.md)

## Backup D · Deployment and review criteria

### Move from offline evidence to a controlled pilot

1. **Offline benchmark.** Freeze ULB splits, train matched models, and publish reproducible metrics, circuit diagnostics, and a validated model bundle.
2. **Artifact-backed scoring.** Serve the bundle through FastAPI. Verify a single bundle version per request, enforce the QSVM deadline, and expose a clear fallback reason in the dashboard.
3. **Shadow evaluation.** Score an approved stream alongside the existing fraud engine. Measure disagreements, false alerts, latency, drift, and analyst workload.
4. **Controlled deployment.** Validate access controls, audit records, retention, latency limits, and rollback before wider use.

![Project roadmap from the current scaffold through offline validation, scoring and dashboard, shadow evaluation, and controlled deployment](../diagrams/img/D22-development-roadmap.svg)

| Review focus | Evidence to present |
| --- | --- |
| Innovation and feasibility | Explain selective routing, small simulator-first circuits, and the matched classical-kernel comparison. |
| Impact and accuracy | Show average precision and recall at fixed false-positive rate, and compare review workload and estimated loss. |
| Scalability and efficiency | Report Stage 1 throughput, fraction routed to the QSVM, kernel build time, peak memory, p95 latency, and fallback rate. |

[Implementation roadmap](../roadmap/README.md) · [Deployment checks](../serving-and-deployment.md#deployment-checks)

## References for slide footers

- [ULB Credit Card Fraud Detection dataset](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud). Counts, anonymized fields, and data provenance.
- [Mixed quantum–classical fraud detection with quantum feature selection](https://arxiv.org/abs/2208.07963). Related research.
- [Exponential concentration in quantum kernel methods](https://arxiv.org/abs/2208.11060). Motivation for inspecting kernel value distributions.
- [Needlecast README](../../README.md). Architecture, scope, and experimental status.
- [Needlecast evaluation protocol](../experiment-protocol.md). Metrics, comparisons, and held-out evaluation.
