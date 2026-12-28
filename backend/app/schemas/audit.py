"""Contracts for the prediction log, analyst reviews, and compliance runtime facts."""

from datetime import datetime
from typing import Literal

from needlecast_ml.evaluation.artifacts import Probability, Record
from pydantic import Field

from backend.app.schemas.api import FallbackReason, Mode, ReviewDecision
from backend.app.schemas.assistant import AnalystId, Ref

ReviewAction = Literal["approve", "reject", "escalate"]
Route = Literal["classical_only", "quantum_rescored", "classical_fallback"]


class PredictionRecord(Record):
    request_id: str
    occurred_at: datetime
    mode: Mode
    bundle_id: str
    policy_id: str
    classical_score: Probability
    quantum_score: Probability | None
    final_score: Probability
    threshold: Probability | None
    decision: ReviewDecision
    route: Route
    route_reason: str
    fallback_reason: FallbackReason | None


class PredictionList(Record):
    items: list[PredictionRecord]
    total: int


class ReviewRequest(Record):
    request_id: str = Field(min_length=1, max_length=64, pattern=r"^[\w-]+$")
    case_ref: Ref
    analyst_id: AnalystId
    action: ReviewAction
    comment: str = Field(default="", max_length=2000)
    # What the browser was shown. Replaced by the server's own record when it has one.
    ai_decision: ReviewDecision
    ai_score: Probability
    ai_route: Route
    bundle_id: str = Field(min_length=1, max_length=64)
    policy_id: str = Field(min_length=1, max_length=64)


class Review(ReviewRequest):
    # A Clerk user ID when verified, otherwise the browser's random ID.
    analyst_id: str
    analyst_verified: bool
    id: int
    occurred_at: datetime
    ai_verified: bool


class ReviewList(Record):
    items: list[Review]
    total: int


class LiveModel(Record):
    run_id: str
    seed: int
    dataset_sha256: str
    split_manifest_sha256: str
    xgboost_sha256: str
    qsvm_sha256: str
    feature_map: str
    qubits: int
    quantum_routing_enabled: bool
    routing_band: list[float] | None


class Activation(Record):
    occurred_at: datetime
    action: str
    run_id: str
    previous_run_id: str | None
    report_sha256: str


class ComplianceStatus(Record):
    version: str
    database_configured: bool
    audit_tables_ready: bool
    analyst_access_configured: bool
    viewer_access_configured: bool
    clerk_configured: bool
    live_model: LiveModel | None
    activations: list[Activation]
