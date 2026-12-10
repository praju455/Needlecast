"""Define the versioned HTTP contracts for live scoring and sample fixtures."""

from typing import Annotated, Literal

from needlecast_ml.evaluation.artifacts import DISCLAIMER, Probability, Record
from pydantic import Field

Mode = Literal["stub", "live"]
FallbackReason = Literal["quantum_timeout", "quantum_unavailable"]
ReviewDecision = Literal["clear", "review"]


class ModeEnvelope(Record):
    mode: Mode = "stub"
    disclaimer: str | None = DISCLAIMER


class Health(ModeEnvelope):
    status: Literal["ok"] = "ok"
    version: str


class PublishedRun(Record):
    mode: Literal["live"] = "live"
    run_id: str
    policy_id: str
    feature_schema_id: str
    feature_names: list[str]
    dataset_sha256: str
    split_manifest_sha256: str
    seed: int
    quantum_routing_enabled: bool


class Error(ModeEnvelope):
    code: str
    message: str
    request_id: str


class ScoreRequest(Record):
    feature_schema_id: str = Field(min_length=1, max_length=100)
    transaction: dict[Annotated[str, Field(pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,49}$")], float] = (
        Field(min_length=1, max_length=32)
    )
    mode: Mode = "stub"
    explain: bool = False


class FeatureContribution(Record):
    feature: str
    margin_contribution: float


class ScoredModel(Record):
    model_id: str
    score: Probability
    elapsed_ms: float | None


class TraceStage(Record):
    name: str
    invoked: bool
    score: Probability | None
    latency_ms: float | None
    notes: str


class Evidence(Record):
    classical: list[str] = Field(default_factory=list)
    quantum: list[str] = Field(default_factory=list)
    shap: list[FeatureContribution] = Field(default_factory=list)
    support_similarities: list[Probability] = Field(default_factory=list)


class ScoreResponse(ModeEnvelope):
    schema_version: Literal["1"] = "1"
    request_id: str
    bundle_id: str
    policy_id: str
    classical: ScoredModel
    quantum: ScoredModel | None
    final_score: Probability
    threshold: Probability | None
    decision: ReviewDecision
    classical_decision: ReviewDecision | None = None
    route: Literal["classical_only", "quantum_rescored", "classical_fallback"]
    fallback_reason: FallbackReason | None = None
    evidence: Evidence = Field(default_factory=Evidence)
    stages: list[TraceStage]


class JobRequest(Record):
    preset: str = Field(min_length=1, max_length=100)
    dataset_id: str = Field(default="sample-ulb", min_length=1, max_length=100)
    mode: Mode = "stub"


class Job(ModeEnvelope):
    id: str
    status: Literal["queued", "running", "succeeded", "failed"] = "queued"
    progress: int = Field(default=0, ge=0, le=100)
    status_url: str
    result_url: str | None = None
    published_run_id: str | None = None
    error_code: str | None = None
