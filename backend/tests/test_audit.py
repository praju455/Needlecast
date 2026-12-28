"""Verify the prediction log, the two audit roles, and that logging never breaks scoring."""

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr

from backend.app.config import ROOT, ApiSettings
from backend.app.main import create_app

ANALYST = {"Authorization": "Bearer analyst-token"}
VIEWER = {"Authorization": "Bearer viewer-token"}
SCORE = {"feature_schema_id": "sample-v1", "transaction": {"amount": 12.5}}


def settings(url: str) -> ApiSettings:
    return ApiSettings(
        database_url=SecretStr(url),
        audit_analyst_token=SecretStr("analyst-token"),
        audit_viewer_token=SecretStr("viewer-token"),
    )


@pytest.fixture
def database(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'audit.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    command.upgrade(Config(str(ROOT / "backend/alembic.ini")), "head")
    return url


def review(**changes):
    return {
        "request_id": "unknown-request",
        "case_ref": "NC-000000001",
        "analyst_id": "a" * 32,
        "action": "reject",
        "comment": "Card holder did not recognise it.",
        "ai_decision": "review",
        "ai_score": 0.91,
        "ai_route": "classical_only",
        "bundle_id": "browser-bundle",
        "policy_id": "browser-policy",
        **changes,
    }


def test_scores_are_logged_without_feature_values(database):
    with TestClient(create_app(settings(database))) as client:
        scored = client.post("/api/score", json=SCORE).json()
        logged = client.get("/api/audit/predictions", headers=VIEWER).json()
    assert logged["total"] == 1
    record = logged["items"][0]
    assert record["request_id"] == scored["request_id"]
    assert record["final_score"] == scored["final_score"]
    assert record["mode"] == "stub" and record["route_reason"]
    assert record["occurred_at"].endswith(("Z", "+00:00"))
    assert "transaction" not in record and "amount" not in record


def test_reviews_require_the_analyst_role_and_prefer_the_server_record(database):
    with TestClient(create_app(settings(database))) as client:
        scored = client.post("/api/score", json=SCORE).json()
        assert client.post("/api/audit/reviews", json=review()).status_code == 401
        assert client.post("/api/audit/reviews", json=review(), headers=VIEWER).status_code == 403
        assert client.get("/api/audit/reviews").status_code == 401

        unverified = client.post("/api/audit/reviews", json=review(), headers=ANALYST)
        assert unverified.status_code == 201 and unverified.json()["ai_verified"] is False

        # A browser cannot rewrite what the model said for a logged request.
        verified = client.post(
            "/api/audit/reviews",
            json=review(request_id=scored["request_id"], action="approve", ai_score=0.01),
            headers=ANALYST,
        ).json()
        assert verified["ai_verified"] is True
        assert verified["ai_score"] == scored["final_score"]
        assert verified["bundle_id"] == scored["bundle_id"]

        history = client.get("/api/audit/reviews", headers=VIEWER).json()
        assert [row["action"] for row in history["items"]] == ["approve", "reject"]
        only = client.get("/api/audit/reviews?action=reject", headers=VIEWER).json()
        assert only["total"] == 1
        # There is no way to change or remove a review through the API.
        assert client.delete("/api/audit/reviews", headers=ANALYST).status_code == 405


def test_audit_is_closed_by_default_and_scoring_survives_missing_tables(tmp_path):
    bare = TestClient(create_app())
    assert bare.get("/api/audit/reviews", headers=ANALYST).status_code == 503
    status = bare.get("/api/compliance/status").json()
    assert status["database_configured"] is False and status["live_model"] is None

    unmigrated = settings(f"sqlite:///{tmp_path / 'empty.db'}")
    with TestClient(create_app(unmigrated)) as client:
        assert client.post("/api/score", json=SCORE).status_code == 200
        status = client.get("/api/compliance/status").json()
        assert status["audit_tables_ready"] is False and status["live_model"] is None
        assert client.get("/api/audit/predictions", headers=ANALYST).status_code == 503
