import json

from fastapi.testclient import TestClient

from backend.app.config import ApiSettings
from backend.app.main import create_app
from backend.app.services.ieee import MODEL_DIR

client = TestClient(create_app(ApiSettings(_env_file=None)))
meta = json.loads((MODEL_DIR / "meta.json").read_text())


def test_scores_a_row_with_every_column() -> None:
    row = {name: "1" for name in meta["columns"]} | {"TransactionDT": "86400"}
    body = client.post("/api/ieee/score", json={"rows": [row]}).json()
    assert body["results"][0]["status"] == "scored"
    assert 0 <= body["results"][0]["score"] <= 1


def test_refuses_when_too_little_is_supplied() -> None:
    body = client.post("/api/ieee/score", json={"rows": [{"TransactionAmt": "20"}]}).json()
    assert body["results"][0] == {
        "row": 1,
        "status": "not_enough",
        "coverage": body["results"][0]["coverage"],
        "score": None,
        "decision": None,
        "drivers": [],
        "blank": body["results"][0]["blank"],
    }
    assert body["missing_columns"]


def test_identify_without_a_language_model_gives_no_verdict() -> None:
    body = client.post("/api/assistant/identify", json={"columns": ["a", "b"]}).json()
    assert (body["source"], body["relation"]) == ("rules", "unknown")


def test_blank_inputs_are_listed_and_the_numbers_are_explained() -> None:
    result = client.post("/api/ieee/score", json={"rows": [{"ProductCD": "W"}]}).json()
    assert result["results"][0]["blank"][0] == "TransactionAmt"
    body = client.post(
        "/api/assistant/explain-ieee", json={"result": result, "lines": [2], "filled": 0}
    ).json()
    assert body["source"] == "rules"
    assert "1 rows checked: 0 sent to review" in body["overview"]


def test_ulb_upload_refuses_a_row_without_an_amount() -> None:
    row = {f"V{i}": "0" for i in range(1, 29)}
    body = client.post("/api/ulb/score", json={"rows": [row | {"Amount": ""}]}).json()
    assert body["results"][0]["status"] == "not_enough"
    assert body["results"][0]["blank"] == ["Amount"]
