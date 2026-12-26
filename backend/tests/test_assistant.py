"""Verify grounding, rule-based fallbacks, chat tools, and note ownership without a network."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage
from pydantic import SecretStr

from backend.app.config import ApiSettings
from backend.app.main import create_app
from backend.app.schemas.assistant import ScoredItem
from backend.app.services.assistant import Assistant, build_models
from backend.app.services.case_facts import batch_summary, case_facts, unsupported_numbers
from backend.app.services.memory import AnalystNotes, build_notes, connect_database

RECORDING = json.loads(
    (Path(__file__).parents[2] / "frontend/src/content/stream-recording.json").read_text()
)["entries"]
ITEMS = [
    {"ref": f"Line {n}", "amount": entry["transaction"]["Amount"], "result": entry["result"]}
    for n, entry in enumerate(RECORDING, 1)
]
FLAGGED = next(item for item in ITEMS if item["result"]["decision"] == "review")
CLEARED = next(item for item in ITEMS if item["result"]["route"] == "classical_only")
ANALYST, OTHER = "a" * 32, "b" * 32


class FakeModel(GenericFakeChatModel):
    def bind_tools(self, tools, **kwargs):
        return self


class FakeMem0:
    def __init__(self):
        self.rows = {}

    def add(self, messages, user_id, infer):
        assert infer is False
        key = f"note-{len(self.rows)}"
        self.rows[key] = {"id": key, "memory": messages[0]["content"], "user_id": user_id}

    def _mine(self, filters):
        return {"results": [r for r in self.rows.values() if r["user_id"] == filters["user_id"]]}

    def search(self, query, filters, top_k):
        return self._mine(filters)

    def get_all(self, filters, page, page_size):
        return self._mine(filters)

    def get(self, note_id):
        return self.rows[note_id]

    def delete(self, note_id):
        del self.rows[note_id]


def client(*replies, memory=None, per_minute=30, backup=()):
    settings = ApiSettings(
        _env_file=None, database_url=None, assistant_calls_per_minute=per_minute, llm_model=None
    )
    app = create_app(settings)
    # An empty fake model raises when called, like a provider outage.
    models = [("test:main", FakeModel(messages=iter(replies)))] if replies or backup else []
    if backup:
        models.append(("test:backup", FakeModel(messages=iter(backup))))
    notes = AnalystNotes((lambda: memory) if memory else None)
    app.state.assistant = Assistant(settings, notes, app.state.scorer, models)
    return TestClient(app)


def draft(item, **changes):
    row = {
        "ref": item["ref"],
        "action": "needs_checks",
        "summary": "The second opinion moved this over the threshold.",
        "evidence": ["changed"],
        "next_step": "Call the cardholder.",
    }
    return {**row, **changes}


def verdict(service, item):
    response = service.post("/api/assistant/verdicts", json={"items": [item]})
    assert response.status_code == 200
    return response.json()["verdicts"][0]


def test_rules_cover_every_recorded_transaction_without_a_model():
    service = client()
    assert service.get("/api/assistant/status").json() == {
        "model": None,
        "backup": None,
        "memory": False,
    }
    for item in ITEMS:
        result = verdict(service, item)
        assert result["source"] == "rules" and result["rules_reason"] == "not_configured"
        assert result["summary"].startswith(
            "Flagged" if item["result"]["decision"] == "review" else "Cleared"
        )
    # XGBoost alone cleared this case, so rules ask for a check instead of asserting fraud.
    assert verdict(service, FLAGGED)["action"] == "needs_checks"
    assert verdict(service, CLEARED)["action"] == "likely_legitimate"


def test_model_verdict_uses_code_written_evidence():
    reply = "```json\n" + json.dumps({"verdicts": [draft(FLAGGED)]}) + "\n```"
    result = verdict(client(reply), FLAGGED)
    assert result["source"] == "ai" and result["next_step"] == "Call the cardholder."
    facts = case_facts(ScoredItem.model_validate(FLAGGED)).evidence
    assert result["evidence"] == [facts["score"], facts["changed"]]


@pytest.mark.parametrize(
    "changes",
    [
        {"summary": "There is a 97.3% chance of fraud."},
        {"summary": "V27 raised the score."},
        {"summary": "Both models agreed to flag it."},
        {"summary": "The merchant looks unusual."},
        {"next_step": "Block the card within 48 hours."},
        {"action": "likely_legitimate"},
        {"action": "block"},
        {"ref": "Line 999"},
    ],
)
def test_unsupported_model_output_falls_back_to_rules(changes):
    reply = json.dumps({"verdicts": [draft(FLAGGED, **changes)]})
    result = verdict(client(reply), FLAGGED)
    assert result["source"] == "rules" and result["rules_reason"] == "failed_checks"


def test_broken_and_failing_models_fall_back_to_rules():
    good = json.dumps({"verdicts": [draft(FLAGGED)]})
    assert verdict(client("not json", good), FLAGGED)["source"] == "ai"
    assert verdict(client("not json", "[1]"), FLAGGED)["rules_reason"] == "failed_checks"
    # The fake model raises once it runs out of replies, like a provider outage.
    assert verdict(client("not json"), FLAGGED)["rules_reason"] == "unavailable"


def test_backup_model_answers_when_the_main_model_fails():
    good = json.dumps({"verdicts": [draft(FLAGGED)]})
    chat = {"messages": [{"role": "user", "content": "Why?"}]}
    summary = json.dumps({"overview": "12 of 50 were flagged."})

    status = client(backup=[good]).get("/api/assistant/status").json()
    assert (status["model"], status["backup"]) == ("test:main", "test:backup")
    assert verdict(client(good, backup=["unused"]), FLAGGED)["model"] == "test:main"
    assert verdict(client(backup=[good]), FLAGGED)["model"] == "test:backup"
    assert verdict(client("not json", "not json", backup=[good]), FLAGGED)["model"] == "test:backup"
    result = client(backup=[summary]).post("/api/assistant/summary", json={"items": ITEMS}).json()
    assert result["model"] == "test:backup"
    reply = client(backup=["It was borderline."]).post("/api/assistant/chat", json=chat).json()
    assert (reply["model"], reply["reply"]) == ("test:backup", "It was borderline.")
    # Trying the backup counts toward the shared limit.
    capped = client(backup=[good], per_minute=1)
    assert verdict(capped, FLAGGED)["rules_reason"] == "rate_limited"


def test_models_are_ordered_and_a_missing_key_is_skipped(monkeypatch):
    for name in ("GOOGLE_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    names = {
        "llm_model": "google_genai:gemini-3.8-flash",
        "llm_backup_model": "groq:openai/gpt-oss-120b",
    }
    both = ApiSettings(_env_file=None, **names, llm_api_key="a", llm_backup_api_key="b")
    assert [name for name, _ in build_models(both)] == list(names.values())
    backup_only = ApiSettings(_env_file=None, **names, llm_backup_api_key="b")
    assert [name for name, _ in build_models(backup_only)] == [names["llm_backup_model"]]
    assert build_models(ApiSettings(_env_file=None, **names)) == []


def test_call_budget_limits_the_public_endpoint():
    good = json.dumps({"verdicts": [draft(FLAGGED)]})
    service = client(good, good, per_minute=1)
    assert verdict(service, FLAGGED)["source"] == "ai"
    assert verdict(service, FLAGGED)["rules_reason"] == "rate_limited"
    body = {"messages": [{"role": "user", "content": "Why?"}]}
    assert service.post("/api/assistant/chat", json=body).json()["code"] == "assistant_busy"


def test_analyst_note_allows_a_legitimate_suggestion():
    item = {**FLAGGED, "notes": "Cardholder confirmed the purchase."}
    reply = json.dumps({"verdicts": [draft(item, action="likely_legitimate")]})
    assert verdict(client(reply), item)["action"] == "likely_legitimate"


def test_batch_totals_match_the_recording():
    items = [ScoredItem.model_validate(item) for item in ITEMS]
    totals = batch_summary(items)
    review = [item for item in ITEMS if item["result"]["decision"] == "review"]
    assert (totals.scored, totals.flagged, totals.cleared) == (50, 12, 38)
    assert totals.quantum_rescored == 26 and totals.quantum_changed == 12
    top = max(review, key=lambda item: item["result"]["final_score"])
    assert "moved 12 from cleared to flagged and 0 from flagged to cleared" in totals.overview
    assert totals.near_threshold_total >= len(totals.near_threshold)
    assert totals.review_first[0] == top["ref"] and len(totals.review_first) == 3


def test_batch_overview_is_checked():
    body = {"items": ITEMS}
    good = client(json.dumps({"overview": "12 of 50 were flagged. Start with the highest."}))
    assert good.post("/api/assistant/summary", json=body).json()["source"] == "ai"
    bad = client(json.dumps({"overview": "19 of 50 were flagged."}))
    result = bad.post("/api/assistant/summary", json=body).json()
    assert result["source"] == "rules" and "12 flagged" in result["overview"]
    assert client().post("/api/assistant/summary", json={"items": []}).status_code == 422


def test_number_checks_allow_rounding_refs_and_list_markers():
    assert unsupported_numbers("1. About 35% for Line 77.", ["35.4%"], ["Line 77"]) == []
    assert unsupported_numbers("36% and 1,200", ["35.4%", "1200"]) == ["36"]


def test_chat_reads_transactions_and_reports_unmatched_numbers():
    call = {"name": "get_transaction", "args": {"ref": CLEARED["ref"]}, "id": "1"}
    memory = FakeMem0()
    memory.add([{"content": "Keep answers short."}], user_id=ANALYST, infer=False)
    service = client(
        AIMessage("", tool_calls=[call]), AIMessage("It is 88.8% safe."), memory=memory
    )
    body = {
        "messages": [{"role": "user", "content": "Was this cleared?"}],
        "items": [FLAGGED, CLEARED],
        "focus": FLAGGED["ref"],
        "analyst_id": ANALYST,
    }
    result = service.post("/api/assistant/chat", json=body).json()
    assert result["tools_used"] == ["get_transaction"]
    assert result["unverified_numbers"] == ["88.8"]
    assert [note["text"] for note in result["notes_used"]] == ["Keep answers short."]


def test_chat_never_shows_an_untested_what_if():
    def ask(question, item, scorer=None):
        service = client("It would be 30.1%.")
        if scorer:
            service.app.state.assistant.scorer = scorer
        body = {
            "messages": [{"role": "user", "content": question}],
            "items": [item],
            "focus": item["ref"],
        }
        return service.post("/api/assistant/chat", json=body).json()

    class Scorer:
        def score(self, payload, request_id):
            assert payload.transaction["Amount"] == 5
            return ScoredItem.model_validate(CLEARED).result

    inputs = {**FLAGGED, "transaction": RECORDING[ITEMS.index(FLAGGED)]["transaction"]}
    question = "What if the Amount were 5?"
    tested = ask(question, inputs, Scorer())
    assert tested["tools_used"] == ["rescore_what_if"] and "30.1%" in tested["reply"]
    assert tested["unverified_numbers"] == ["30.1"]
    # Without saved inputs, or without a value to test, the invented answer is replaced.
    assert ask(question, FLAGGED)["reply"].startswith("I could not re-score this change here")
    assert ask("What if it were cheaper?", inputs)["reply"].startswith("I did not re-score")
    assert ask("Why was this flagged?", FLAGGED)["reply"] == "It would be 30.1%."


def test_chat_needs_a_model_and_a_question():
    body = {"messages": [{"role": "user", "content": "Why?"}]}
    assert client().post("/api/assistant/chat", json=body).json()["code"] == "assistant_disabled"
    body["messages"].append({"role": "assistant", "content": "Because."})
    assert client("x").post("/api/assistant/chat", json=body).status_code == 422


def test_notes_belong_to_one_analyst():
    service = client(memory=FakeMem0())
    path = "/api/assistant/notes"
    assert service.post(path, json={"analyst_id": ANALYST, "text": "Called."}).status_code == 200
    mine = service.post(f"{path}/search", json={"analyst_id": ANALYST}).json()["notes"]
    assert [note["text"] for note in mine] == ["Called."]
    assert service.post(f"{path}/search", json={"analyst_id": OTHER}).json()["notes"] == []
    target = {"id": mine[0]["id"]}
    assert service.post(f"{path}/delete", json={"analyst_id": OTHER, **target}).status_code == 404
    assert service.post(f"{path}/delete", json={"analyst_id": ANALYST, **target}).status_code == 200
    assert service.post(f"{path}/search", json={"analyst_id": ANALYST}).json()["notes"] == []


def test_notes_report_when_memory_is_off_or_failing():
    body = {"analyst_id": ANALYST, "text": "Called."}
    off = client().post("/api/assistant/notes", json=body)
    assert off.status_code == 503 and off.json()["code"] == "memory_disabled"
    broken = client(memory=object()).post("/api/assistant/notes", json=body)
    assert broken.status_code == 503 and broken.json()["code"] == "memory_unavailable"

    class RateLimitError(Exception):
        pass

    class Full(FakeMem0):
        def add(self, messages, user_id, infer):
            raise RateLimitError

    limited = client(memory=Full()).post("/api/assistant/notes", json=body)
    assert limited.status_code == 503 and limited.json()["code"] == "memory_limit"


def test_blank_settings_leave_the_assistant_off():
    settings = ApiSettings(_env_file=None, llm_model="", llm_api_key="", mem0_api_key="")
    assert (settings.llm_model, settings.llm_api_key, settings.mem0_api_key) == (None, None, None)


def test_note_storage_follows_the_settings():
    def enabled(**values):
        return build_notes(ApiSettings(_env_file=None, **values)).enabled

    gemini = {"llm_backup_model": "google_genai:gemini-3.8-flash", "llm_backup_api_key": "g"}
    url = {"mem0_database_url": "postgresql+psycopg://user@localhost/notes"}
    assert enabled(**url, **gemini) and enabled(mem0_api_key="m")
    assert not enabled() and not enabled(**url)
    with pytest.raises(ValueError, match="PostgreSQL"):
        connect_database(SecretStr("sqlite:///notes.db"), SecretStr("g"))
