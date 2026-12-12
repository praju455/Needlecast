"""Verify migrations, durable idempotency, deadlines, and published bundle integrity."""

import os
import shutil
from pathlib import Path
from threading import Event
from uuid import uuid4

import numpy as np
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.features.experiment import FEATURE_NAMES
from pydantic import SecretStr
from sqlalchemy import create_engine, select

from backend.app.config import ROOT, ApiSettings
from backend.app.main import create_app
from backend.app.services.database import RunCatalog, RunReference, activation_events
from backend.app.services.errors import ServiceError
from backend.app.services.live_scoring import QuantumWorkers
from backend.app.services.model_bundles import ModelBundles, PublishedBundle
from backend.app.services.run_evidence import summarize


@pytest.fixture
def database(tmp_path, monkeypatch):
    url = os.getenv("NEEDLECAST_TEST_DATABASE_URL") or f"sqlite:///{tmp_path / 'state.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    command.upgrade(Config(str(ROOT / "backend/alembic.ini")), "head")
    return url


def test_live_jobs_require_authorization_and_survive_restart(database):
    settings = ApiSettings(database_url=SecretStr(database), job_api_token=SecretStr("test-token"))
    headers = {"Authorization": "Bearer test-token", "Idempotency-Key": "live-ulb-repeat"}
    payload = {"preset": "ulb-cascade", "dataset_id": "ulb-2013-kaggle-v3", "mode": "live"}
    with TestClient(create_app(settings)) as client:
        assert client.post("/api/jobs/run", json=payload).status_code == 401
        assert (
            client.post(
                "/api/jobs/run", headers=headers, json={**payload, "preset": "unknown"}
            ).status_code
            == 422
        )
        created = client.post("/api/jobs/run", headers=headers, json=payload)
        assert created.status_code == 202 and created.json()["status"] == "queued"
    with TestClient(create_app(settings)) as client:
        job = created.json()
        assert client.get(job["status_url"]).status_code == 401
        assert client.get(job["status_url"], headers=headers).json() == job
        assert client.post("/api/jobs/run", headers=headers, json=payload).json() == job
        different = client.post(
            "/api/jobs/run", headers=headers, json={**payload, "preset": "ulb-baselines"}
        )
        assert different.status_code == 409


def test_activation_audit_matches_committed_pointer(database):
    engine = create_engine(database)
    first = RunReference(f"audit-{uuid4().hex}", "first/report.json", "a" * 64, 42, "classical")
    second = RunReference(f"audit-{uuid4().hex}", "second/report.json", "b" * 64, 43, "classical")
    catalog = RunCatalog(engine)
    try:
        catalog.activate(first)
        catalog.activate(second)
        with pytest.raises(ServiceError, match="already belongs"):
            catalog.activate(
                RunReference(second.id, "other/report.json", "c" * 64, 43, "classical")
            )
        assert catalog.find() == second
        catalog.activate(first, action="rollback")
        assert catalog.find() == first
        with engine.connect() as conn:
            rows = conn.execute(
                select(
                    activation_events.c.action,
                    activation_events.c.previous_run_id,
                    activation_events.c.run_id,
                )
                .where(activation_events.c.run_id.in_((first.id, second.id)))
                .order_by(activation_events.c.id)
            ).all()
        assert len(rows) == 3
        assert rows[1] == ("activate", first.id, second.id)
        assert rows[2] == ("rollback", second.id, first.id)
    finally:
        engine.dispose()


def test_quantum_wait_releases_request_and_bounds_outstanding_work():
    running, unblock, finished = Event(), Event(), Event()
    workers = QuantumWorkers(1)

    def slow():
        running.set()
        unblock.wait(2)
        finished.set()
        return 0.9

    try:
        with pytest.raises(TimeoutError):
            workers.score(slow, 0.02)
        assert running.is_set() and not finished.is_set()
        assert workers.score(lambda: pytest.fail("No work should be queued."), 0.02) is None
    finally:
        unblock.set()
        workers.close()


def test_real_bundle_activation_and_timeout(database, tmp_path, monkeypatch):
    source = Path(os.environ.get("NEEDLECAST_TEST_ARTIFACTS", ROOT / "artifacts"))
    csv = ROOT / "datasets/creditcard.csv"
    report = source / "m07-ulb-cascade-v1/report.json"
    if not csv.is_file() or not report.is_file():
        pytest.skip("Reproduce M07 locally to run the real ULB serving test.")
    local = tmp_path / "bundles"
    shutil.copytree(report.parent, local / "valid")
    shutil.copytree(report.parent, local / "invalid")
    (local / "invalid/seed-42/qsvm.npz").write_bytes(b"corrupt")
    engine = create_engine(database)
    store = ModelBundles(local, RunCatalog(engine))
    classical = store.publish("ulb-test-classical", "valid/report.json", 42, "classical")
    shadow = store.publish("ulb-test-shadow", "valid/report.json", 42, "selected")
    evidence = summarize(shadow, lambda name: (source / name).read_bytes())
    assert evidence.benchmark[0].metrics.true_positives == 56
    assert len(evidence.splits) == 3
    if (source / "m05-ulb-diagnostics-v1/report.json").is_file():
        assert len(evidence.circuits) == 3 and evidence.kernel is not None
        assert len(evidence.kernel.matrix) == 16
        assert evidence.kernel.classes == [0] * 8 + [1] * 8
    if (source / "m06-ulb-hqnn-v1/report.json").is_file():
        assert {layer.label for layer in evidence.hqnn_gradients} == {
            "encoder",
            "head",
            "quantum_1",
            "quantum_2",
        }
    if (source / "m10-ulb-robustness-v1.json").is_file():
        assert evidence.noise is not None and len(evidence.noise.scenarios) == 12
        assert evidence.noise.paired_rows == 498
    for location in ("../report.json", "invalid/report.json"):
        with pytest.raises(ServiceError, match="failed validation"):
            store.publish("invalid", location, 42, "selected")
        assert store.get().reference == shadow.reference
    assert shadow.policy.band is not None
    dataset, split, _ = load_frozen_ulb(csv, source / "ulb-2013-kaggle-v3-splits.json")
    rows = dataset.features[split.test[:3000]]
    window = shadow.config.calibration.scores(shadow.classical.predict_proba(rows)[:, 1:2])
    row = rows[np.flatnonzero(shadow.policy.eligible(window))[0]]
    request = {
        "feature_schema_id": "ulb-v1",
        "mode": "live",
        "explain": True,
        "transaction": dict(zip(FEATURE_NAMES, row.tolist(), strict=True)),
    }
    try:
        with TestClient(
            create_app(ApiSettings(database_url=SecretStr(database), bundle_dir=local))
        ) as client:
            assert client.get("/api/runs/active").json()["run_id"] == shadow.reference.id
            assert client.get("/api/runs/never-published").status_code == 404
            published = client.get("/api/runs/active/evidence").json()
            assert published["run"]["run_id"] == shadow.reference.id
            assert published["splits"] == [] and published["kernel"] is None
            assert published["benchmark"][0]["metrics"]["true_positives"] == 56
            assert (
                client.get("/api/runs/ulb-test-classical").json()["run_id"]
                == classical.reference.id
            )
            scored = client.post("/api/score", json=request)
            assert scored.status_code == 200 and scored.json()["mode"] == "live"
            assert scored.json()["route"] == "quantum_rescored"
            matched = scored.json()["evidence"]
            assert len(matched["shap"]) == 6
            assert len(matched["support_similarities"]) == 3
            assert matched["support_similarities"] == sorted(
                matched["support_similarities"], reverse=True
            )
            assert (
                client.post(
                    "/api/score", json={**request, "transaction": {"Amount": 10}}
                ).status_code
                == 422
            )

            started, release = Event(), Event()

            def slow(bundle, inputs):
                started.set()
                release.wait(2)
                return 0.8

            with monkeypatch.context() as patch:
                patch.setattr(PublishedBundle, "quantum_score", slow)
                try:
                    fallback = client.post("/api/score", json=request).json()
                    assert started.is_set()
                    assert fallback["fallback_reason"] == "quantum_timeout"
                    assert fallback["evidence"]["support_similarities"] == []
                    assert fallback["bundle_id"] == shadow.reference.id
                    assert fallback["stages"][1]["latency_ms"] < 100
                finally:
                    release.set()
            store.rollback(classical.reference.id)
            bypass = client.post("/api/score", json=request).json()
            assert bypass["bundle_id"] == classical.reference.id
            assert bypass["route"] == "classical_only"
            assert fallback["decision"] == bypass["decision"]
            assert scored.json()["classical_decision"] == bypass["decision"]
            assert fallback["final_score"] == bypass["final_score"]
    finally:
        engine.dispose()
