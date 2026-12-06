# Needlecast v0.1.0 release candidate

The candidate is for a private, controlled ULB demonstration. It serves the validation-selected XGBoost-only policy by default. The QSVM cascade is available for shadow evaluation. The dashboard exposes decision traces, held-out metrics, and measured circuit diagnostics. Queued live experiments require a separate worker.

## Benchmark record

| Check | Result |
| --- | --- |
| ULB held-out benchmark | 56,962 transactions and 75 fraud cases. Both policies caught 56 frauds. |
| Average precision across five seeds | 0.7913 for XGBoost and 0.7959 for the selected cascade. |
| Illustrative reference cost | ₹3,865.54 for XGBoost and ₹3,872.54 for the selected cascade. |
| Latest ULB window | Both policies reached 58.33% recall across 12 fraud cases. |
| PaySim scale | One million distinct held-out transactions scored in a median 0.6431 seconds on the local CPU batch path. |

[Training and comparable metrics](model-training.md) · [Robustness and scale](roadmap/M10-robustness-and-scale.md)

IEEE-CIS evaluation awaits approved access. Hardware experiments and population-level validation on an approved production dataset remain open. The [MIT license](../LICENSE) accompanies the code. Published source distributions should link to the individual dataset terms and omit raw data and private model artifacts.

## Local release evidence

| Item | Result |
| --- | --- |
| Source | Local changes on base `089cfdb4c03cdb993ec7b477bb65f54f3a23e1ac`. The base revision predates the release work. |
| Private package | `artifacts/release-candidate-v0.1.0/` contains 22 checked assets and its manifest. |
| Package manifest SHA-256 | `c25e6b2c8eea91dcc35ffcdf35c0327fa3e7a689fe8509a3c263eb58b2cc729f` |
| M07 report SHA-256 | `8e7c86ff1b05c751551589fa7bbff318809b66c06365f431ae7913073b47d9f2` |
| Clean source export | A fresh frontend install, production build, generated-contract comparison, and local gates passed. The file inventory is `artifacts/m11-source-inventory.sha256`. |
| Rollback rehearsal | An isolated API and SQLite catalog scored the prior and candidate models, rejected a corrupt bundle, and restored the prior score, threshold, decision, and policy. |
| Rollback evidence SHA-256 | `ee466eea52e03c49f5b61170beda65ec9ecb9c6e22669aafbbbfca2dbe030512` |
| PostgreSQL driver and HTTP rehearsal | The backend suite passed against embedded PostgreSQL over psycopg. The HTTP rehearsal restored the prior score and verified that the restricted runtime role could read the catalog and enqueue jobs while activation writes were denied. The in-app browser displayed a live scoring trace for the restored bundle. |
| PostgreSQL rehearsal SHA-256 | `4077a22129d7a5e3a0ee8a00d412d5f69c86596a460389b033b409e17fee70e6` |
| Images and Git tag | Pending a clean committed revision and a working Docker engine. Docker Desktop startup timed out locally and the engine socket was unavailable. The manifest has no image identities. |

## Validate a package and rehearse rollback

```bash
export PYTHONPATH=.:ml/src
python scripts/package_release.py verify artifacts/release-candidate-v0.1.0
python scripts/rehearse_release.py artifacts/release-candidate-v0.1.0 \
  --output artifacts/m11-release-rehearsal-repeat.json
```

The rehearsal creates a temporary catalog and scores synthetic input. Each successful model transition writes a committed activation event with its previous and target run IDs, timestamp, action, and report checksum. A rejected publication leaves the active pointer and audit sequence intact.

## Controlled rollout and rollback

1. Build the exact reviewed revision with a clean checkout. Set `SOURCE_REVISION` to `git rev-parse HEAD` and set `NEEDLECAST_IMAGE_TAG` to the candidate version. Run the CI gates and read-only mount and health checks.
2. From that checkout, run `python scripts/package_release.py package --output artifacts/release-v0.1.0 --backend-image needlecast/backend:0.1.0 --frontend-image needlecast/frontend:0.1.0`. The manifest records both local immutable image IDs, platform, and any registry digests present. Retain the manifest checksum alongside the deployment record.
3. Set `NEEDLECAST_RELEASE_DIR` to the verified package directory. Use `docker-compose.yml` with `docker-compose.live.yml` on a private host and configure a reachable PostgreSQL database. Run Alembic and publication with database owner credentials in an operator shell. Give the API role SELECT on `published_runs` and `active_run` and SELECT and INSERT on `experiment_jobs`, plus database connection and schema usage. Reserve activation and audit writes for the operator.
4. Check live `/health`, the published run and bundle ID, and a synthetic score. Keep the previous package and catalog snapshot available. Leave QSVM routing disabled for the initial release and use the sample mode for public demos.
5. If health, provenance, latency, or scoring checks fail, run `python -m backend.app.publish rollback <prior-run-id>` with operator access. Recheck health, the active run, the recorded audit event, and the expected prior score. For an application image rollback, deploy the retained image IDs and confirm their schema compatibility before serving requests.
6. Sign off the rollout record after the real PostgreSQL and container checks pass. Tag the checked commit and attach its benchmark record and matching image and artifact identifiers.

Use an environment or secret store for database credentials and any live job token. The live Compose configuration binds services to loopback, mounts bundles read-only, and rotates the backend and frontend container logs. The scoring log records request and bundle identifiers, decision route, and fallback reason. Raw transaction features, credentials, and support records belong outside the log. Keep the active and rollback artifacts and audit records for the approved operating period. Apply the deployment's retention policy to logs and completed jobs.
