"""Define the contracts for grounded verdicts, batch summaries, analyst chat, and notes."""

from typing import Annotated, Literal

from needlecast_ml.evaluation.artifacts import Record
from pydantic import Field

from backend.app.schemas.api import ScoreResponse
from backend.app.schemas.ieee import IeeeResponse

Action = Literal["likely_fraud", "needs_checks", "likely_legitimate"]
Source = Literal["ai", "rules"]
RulesReason = Literal["not_configured", "unavailable", "rate_limited", "failed_checks"]
CaseStatus = Literal["open", "verify", "confirmed", "genuine"]
Ref = Annotated[str, Field(min_length=1, max_length=60, pattern=r"^[\w .#-]+$")]
AnalystId = Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]


class ScoredItem(Record):
    ref: Ref
    amount: float | None = Field(default=None, ge=0)
    result: ScoreResponse
    status: CaseStatus | None = None
    notes: str = Field(default="", max_length=2000)


class ChatItem(ScoredItem):
    # Used only to re-score what-if questions. Values are never sent to the language model.
    transaction: dict[Annotated[str, Field(max_length=50)], float] | None = Field(
        default=None, max_length=32
    )


class AssistantStatus(Record):
    model: str | None
    backup: str | None
    memory: bool


class VerdictRequest(Record):
    items: list[ScoredItem] = Field(min_length=1, max_length=10)


class Verdict(Record):
    ref: str
    source: Source
    model: str | None = None
    rules_reason: RulesReason | None = None
    action: Action
    summary: str
    evidence: list[str]
    missing: str
    next_step: str


class VerdictResponse(Record):
    verdicts: list[Verdict]


class SummaryRequest(Record):
    items: list[ScoredItem] = Field(min_length=1, max_length=100)


class Driver(Record):
    feature: str
    cases: int


class SummaryResponse(Record):
    source: Source
    model: str | None = None
    rules_reason: RulesReason | None = None
    overview: str
    scored: int
    flagged: int
    cleared: int
    quantum_rescored: int
    quantum_changed: int
    fallbacks: int
    review_first: list[str]
    near_threshold: list[str]
    near_threshold_total: int
    drivers: list[Driver]


class ChatMessage(Record):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(Record):
    messages: list[ChatMessage] = Field(min_length=1, max_length=20)
    items: list[ChatItem] = Field(default_factory=list, max_length=100)
    focus: Ref | None = None
    analyst_id: AnalystId | None = None


class Note(Record):
    id: str
    text: str
    created_at: str | None = None


class ChatResponse(Record):
    reply: str
    model: str
    tools_used: list[str]
    notes_used: list[Note]
    unverified_numbers: list[str]


class NoteRequest(Record):
    analyst_id: AnalystId
    text: str = Field(min_length=1, max_length=2500)


class NoteSearch(Record):
    analyst_id: AnalystId
    query: str = Field(default="", max_length=500)


class NoteDelete(Record):
    analyst_id: AnalystId
    id: str = Field(min_length=1, max_length=100, pattern=r"^[\w-]+$")


class NoteList(Record):
    notes: list[Note]


class Accepted(Record):
    accepted: Literal[True] = True


class IdentifyRequest(Record):
    columns: list[Annotated[str, Field(max_length=64)]] = Field(min_length=1, max_length=600)


class IdentifyResponse(Record):
    source: Literal["ai", "rules"]
    model: str | None = None
    rules_reason: RulesReason | None = None
    relation: Literal["card_fraud", "partly_related", "unrelated", "unknown"]
    explanation: str
    amount_column: str | None = None


class IeeeExplainRequest(Record):
    result: IeeeResponse
    lines: list[int] = Field(min_length=1, max_length=100)
    filled: int = Field(default=0, ge=0, le=10_000)


class Explanation(Record):
    source: Source
    model: str | None = None
    rules_reason: RulesReason | None = None
    overview: str
