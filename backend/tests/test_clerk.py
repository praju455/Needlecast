"""Verify Clerk session checks with a locally generated key in place of Clerk's."""

import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.tests.test_audit import database, review, settings  # noqa: F401

ISSUER = "https://example.clerk.accounts.dev"
SITE = "http://127.0.0.1:3417"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def token(role="analyst", *, key=KEY, **claims):
    now = int(time.time())
    body = {"sub": "user_2abcdefghijklmnopqrstuvwxyz", "iss": ISSUER, "azp": SITE, "iat": now}
    body |= {"exp": now + 60, "role": role, **claims}
    return {"Authorization": f"Bearer {jwt.encode(body, key, algorithm='RS256')}"}


@pytest.fixture
def client(database, monkeypatch):  # noqa: F811
    monkeypatch.setattr(
        jwt.PyJWKClient,
        "get_signing_key_from_jwt",
        lambda self, _: SimpleNamespace(key=KEY.public_key()),
    )
    config = settings(database).model_copy(
        update={"clerk_issuer": ISSUER, "clerk_authorized_parties": [SITE]}
    )
    with TestClient(create_app(config)) as test_client:
        yield test_client


def test_review_records_the_signed_in_user_not_the_browser_id(client):
    saved = client.post("/api/audit/reviews", json=review(), headers=token())
    assert saved.status_code == 201
    assert saved.json()["analyst_id"] == "user_2abcdefghijklmnopqrstuvwxyz"
    assert saved.json()["analyst_verified"] is True
    assert client.get("/api/audit/reviews", headers=token("viewer")).json()["total"] == 1
    assert client.get("/api/compliance/status").json()["clerk_configured"] is True


def test_clerk_rejects_bad_sessions_and_missing_roles(client):
    post = lambda headers: client.post("/api/audit/reviews", json=review(), headers=headers)  # noqa: E731
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    assert post(token("viewer")).status_code == 403
    assert post(token(None)).status_code == 403
    assert post(token(exp=int(time.time()) - 60)).status_code == 401
    assert post(token(iss="https://elsewhere.example")).status_code == 401
    assert post(token(azp="https://elsewhere.example")).status_code == 401
    assert post(token(key=other)).status_code == 401
    # Shared tokens stop working once Clerk is configured.
    assert post({"Authorization": "Bearer analyst-token"}).status_code == 401
