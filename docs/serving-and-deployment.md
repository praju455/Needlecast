# Serving and deployment

The API and dashboard support seeded demo responses and live scoring from a validated M07 model bundle. Live experiment requests enter a durable queue for an external worker.

![Scoring sequence from the browser to the classical screen and conditional QSVM](diagrams/img/D21-scoring-sequence.svg)

## API routes

| Method and path | Response or action |
| --- | --- |
| `GET /health` | API health, version, and mode |
| `GET /api/datasets` | Dataset provenance, split windows, counts, and label prevalence |
| `GET /api/pipeline/reduction` | Feature schema, reducer version, dimensions, and scaling summaries |
| `GET /api/models/comparison` | Metrics, precision–recall and ROC curves, and evaluation provenance |
| `GET /api/models/ablations` | Matched changes, metric deltas, routing load, and interval methods |
| `GET /api/diagnostics/circuits` | Circuit references, depth, and gate counts |
| `GET /api/diagnostics/kernel` | Sampled similarity matrix, variance, and alignment |
| `GET /api/diagnostics/hqnn` | Loss summaries and layer-level gradient variance |
| `GET /api/diagnostics/noise` | Noise and shot settings with paired measurements |
| `POST /api/score` | Versioned stage trace and review decision |
| `GET /api/assistant/status` | Connected language model and whether notes are enabled |
| `POST /api/assistant/verdicts` | Suggested verdicts for up to 10 scored transactions |
| `POST /api/assistant/summary` | Totals and a short briefing for up to 100 scored transactions |
| `POST /api/assistant/chat` | Answer an analyst's question about the supplied transactions |
| `POST /api/assistant/notes`, `/notes/search`, `/notes/delete` | Save, find, and delete one analyst's notes |
| `GET /api/runs/{id}` | Active or retained published run metadata and input schema |
| `GET /api/runs/{id}/evidence` | Held-out comparison and available split, transform, circuit, kernel, and HQNN summaries |
| `GET /api/compliance/status` | Audit configuration, live model and activation history |
| `GET /api/audit/predictions`, `GET`, `POST /api/audit/reviews` | Token-protected [audit trail](standards-compliance.md#the-audit-trail) |
| `POST /api/jobs/run` | Queue an approved experiment preset for an authorized caller |
| `GET /api/jobs/{id}` | Return the job state and the published run ID when available |

Use `GET /api/runs/active` for the active run or pass a published run ID to retrieve retained metadata. Run lookups return only validated, published metadata. Sample artifact responses include `schema_version`, `run_id`, `created_at`, `dataset_id`, `split_id`, and `data`. The sample circuit SVGs are available under `/api/circuit-assets/{name}`.

## Scoring contract

A request includes `feature_schema_id`, a `transaction` object containing the approved feature values, and `mode`. Live mode uses `ulb-v1` and requires exactly `V1` through `V28` plus a nonnegative `Amount`. It uses the original ULB feature definitions and amount units. Sample mode uses `sample-v1` and accepts either a nonnegative `amount` or `angle_1` through `angle_4` in [0, π]. A score trace contains the request, bundle, policy, and model IDs, stage scores, elapsed times, applied threshold, decision, and evidence. A null threshold means the frozen policy sends no cases to review on that route.

This example shows a demo fallback. Live fallbacks include the bundle ID, the classical score and threshold, and a typed quantum failure reason.

```json
{
  "schema_version": "1",
  "request_id": "example-01",
  "mode": "stub",
  "disclaimer": "Placeholder data. Scores, metrics, and diagnostics are illustrative.",
  "bundle_id": "sample-bundle",
  "policy_id": "sample-policy",
  "classical": {"model_id": "sample-classical", "score": 0.48, "elapsed_ms": null},
  "route": "classical_fallback",
  "quantum": null,
  "final_score": 0.48,
  "threshold": 0.60,
  "decision": "clear",
  "fallback_reason": "quantum_timeout",
  "evidence": {"classical": [], "quantum": []},
  "stages": [
    {"name": "Classical screen", "invoked": true, "score": 0.48, "latency_ms": null, "notes": "Placeholder score."},
    {"name": "Quantum re-score", "invoked": true, "score": null, "latency_ms": null, "notes": "Illustrative timeout."}
  ]
}
```

The service returns `classical_only` for bypass, `quantum_rescored` for a completed second score, and `classical_fallback` when an eligible request cannot use a quantum score. The quantum result is null on bypass and fallback. A worker deadline returns `quantum_timeout`. Worker saturation or an unavailable result returns `quantum_unavailable`. A timed-out thread can finish in the background. The bounded pool reserves its slot until it completes and rejects excess work immediately.

Live jobs accept the `ulb-baselines`, `ulb-quantum-diagnostics`, and `ulb-cascade` presets for dataset `ulb-2013-kaggle-v3`. Submission and live status lookups require the configured `JOB_API_TOKEN` as a bearer credential. An `Idempotency-Key` returns the original job on an identical retry and returns HTTP 409 if the request changes. Live requests return HTTP 202 and remain queued for a separate worker. Demo jobs simulate their result using existing fixtures. Error responses contain the request ID, a stable code, and a safe message. Default logs omit request bodies, raw features, and credentials.

## Run artifact-backed scoring

Reproduce [M07](model-training.md#m07--evaluate-the-xgboost-and-qsvm-cascade) and install `backend/requirements.txt`. Set `DATABASE_URL` to a PostgreSQL URL using the `postgresql+psycopg` driver. Set `BUNDLE_DIR` to the directory that contains the M07 output. The development example uses the repository's `artifacts/` directory.

```bash
export PYTHONPATH=.:ml/src
export BUNDLE_DIR=artifacts
python -m alembic -c backend/alembic.ini upgrade head
python -m backend.app.publish activate ulb-classical \
  --report m07-ulb-cascade-v1/report.json --seed 42
python -m uvicorn backend.app.main:app --no-access-log
```

Activation defaults to the frozen XGBoost-only policy. To exercise the validation-selected hybrid policy in shadow mode, use `activate ulb-shadow` with the same report and seed plus `--enable-quantum`. The service verifies the report and model checksums, transform compatibility, and smoke-test scores before committing the active pointer. Changed artifacts require a new run ID. Mount issued bundles read-only and retain earlier versions for rollback.

```bash
curl -fsS http://127.0.0.1:8000/api/runs/active
python -c 'import json; print(json.dumps({"mode": "live", "feature_schema_id": "ulb-v1", "transaction": {**{f"V{i}": 0 for i in range(1, 29)}, "Amount": 42.5}}))' |
  curl -fsS http://127.0.0.1:8000/api/score -H 'Content-Type: application/json' --data-binary @-
python -m backend.app.publish rollback ulb-classical
```

The request uses synthetic features to exercise the trained model. Live health returns HTTP 503 if the catalog or active model is unavailable.

### M08 verification

The local FastAPI integration test used the real M07 seed-42 ULB bundle and an isolated SQLite catalog. It rejected a corrupted bundle and an escaping artifact path, served active and retained metadata, preserved classical decisions on timeout, and restored the previous run on rollback. The emitted migration and conflict-handling SQL also passed on an embedded PostgreSQL engine. A native PostgreSQL server could not start inside the local sandbox. The backend CI job is configured to exercise migrations and durable job submission through the PostgreSQL driver.

For 128 sampled requests per route, median and p99 response times were 1.34 and 1.79 ms on bypass and 1.64 and 2.33 ms with QSVM re-scoring. A blocked quantum worker produced a fallback response in 22.3 ms, including a 20.6 ms quantum wait. These are in-process HTTP test measurements on a local CPU using the isolated catalog.

## AI verdicts, chat, and notes

LangChain connects the API to a language model. Set these on the server and never in the frontend:

| Variable | Use |
| --- | --- |
| `LLM_MODEL` | LangChain `provider:model` name. Installed providers are `google_genai`, `groq`, `openai`, `anthropic`, and `ollama`. |
| `LLM_API_KEY` | Key for that provider. Ollama does not need one. |
| `LLM_BACKUP_MODEL`, `LLM_BACKUP_API_KEY` | Optional second model. It answers when the first one fails or returns broken JSON twice. |
| `LLM_TIMEOUT_SECONDS` | Time limit for each model request, 25 by default |
| `ASSISTANT_CALLS_PER_MINUTE` | Shared limit for each API process, 30 by default |
| `MEM0_DATABASE_URL` | Turns on analyst notes with open-source Mem0 in a PostgreSQL database that offers pgvector. Needs a Gemini key as the main or backup model, which makes notes searchable. The role must be able to create tables and the `vector` extension. |
| `MEM0_API_KEY` | Uses Mem0's hosted service instead when `MEM0_DATABASE_URL` is not set |

Without `LLM_MODEL`, fixed rules write the verdicts and summary, and chat is off. The rules also take over when every model fails, the call limit is reached, or the text does not pass the checks. The dashboard labels which one wrote each verdict.

- **Evidence comes from code.** The API writes the evidence lines, counts, and rankings from the scores. The language model writes the explanation and chooses among the allowed actions.
- **Verdicts are checked.** The API rejects figures, features, or context missing from the evidence, and claims that the models agreed when the QSVM changed the decision. These checks do not prove that every sentence is right.
- **Chat cannot act.** Its tools only read the transactions sent with the question or re-score a copy. An untested what-if answer is replaced, and unmatched figures are marked.
- **Notes stay out of scoring.** The analyst chooses which notes to save. Mem0 stores them under a random browser ID, which is not a sign-in. Chat reads them, and scores and flags never do.

A typical setup uses `google_genai:gemini-3.8-flash` first and `groq:openai/gpt-oss-120b` as the backup. A model without a key is skipped, so scoring still starts. Mem0's hosted service can refuse new notes when its plan limit is reached, and the dashboard then shows a message.

Each language model provider used receives scores, amounts, input names, and analyst notes. It does not receive V1 to V28 values. The public endpoints have no sign-in, so set a spending limit with the provider as well.

## Dashboard

Use **Data source → Published runs** to view the active run. Enter a retained run ID to explore its recorded results. The scoring page calls the active run and identifies the bundle returned on every trace. A score request can opt in to TreeSHAP contributions with `explain: true`. Contributions are presented on the raw XGBoost margin. A successful quantum route can show up to three ranked fidelity similarities. The evidence response excludes support features and row identifiers.

The comparisons use the M07 held-out report. The dashboard also looks for the M01 split manifest and the M05, M06, and M10 reports inside `BUNDLE_DIR`. Supplementary evidence is displayed when it matches the published run provenance. The Noise tab shows finite-shot and depolarization results from the matching M10 study. An unavailable section shows an empty state.

On **Scoring**, submit any valid `ulb-v1` feature object or open **Batch review** to upload or paste a CSV of up to 100 transactions. Include `V1` through `V28` and `Amount`. The dashboard shows the review count and individual scoring traces, and uses the active bundle for every transaction. The two built-in synthetic examples are available when the published seed-42 hybrid policy is active. One bypasses QSVM and the other changes from clear to review after re-scoring.

```bash
python -m backend.app.publish activate ulb-hybrid-demo \
  --report m07-ulb-cascade-v1/report.json --seed 42 --enable-quantum
```

### M09 dashboard verification

The production build displayed real ULB benchmark, kernel, and score evidence through the Next.js proxy. Browser checks exercised a retained run, a missing run, sortable benchmark metrics, and a live TreeSHAP trace. At a 390 px viewport, keyboard activation of the skip link targeted the workspace and the page fit without horizontal overflow. The checked light and dark text pairs exceeded 4.5:1 contrast. Charts have data tables and use static rendering transitions. Loading placeholders respect the reduced-motion preference.

The local backend test verified an actual quantum re-score, three ranked support similarities, and a timed-out quantum stage with classical fallback. The frontend component test verified that the timeout and classical threshold appear in the trace. Chromium could not launch through Playwright in the restricted shell. The browser checks used the in-app browser. The published-run Playwright tests can be run against a live fixture with `NEEDLECAST_BROWSER_LIVE=1`.

## Deployment checks

1. **Local integration.** Run the dashboard, API, and worker as separate services. Mount published artifacts read-only for serving. Test schema validation, bundle activation, rollback, duplicate job submissions, and fallback using fixtures.
2. **Shadow evaluation.** Score an approved stream without changing existing customer decisions. Measure drift, latency, fallback rate, and review volume before setting rollout limits.
3. **Controlled pilot.** Verify authorization, audit records, retention, resource limits, and rollback. Enable bounded quantum re-scoring only after the classical path and fallback are validated.

See [dashboard routes](16-frontend.md) and the [developer guide](21-developer-guide.md) for scaffold usage. See [system design](system-design.md) for bundle publication and [evaluation](experiment-protocol.md) for decision and rollout evidence.
