"""Analyst-facing summary of a single published model version."""

from typing import Literal

from needlecast_ml.evaluation.artifacts import Probability, Record, Trend
from needlecast_ml.evaluation.baseline_report import OperatingMetrics, PrecisionRecallCurve
from pydantic import Field

from backend.app.schemas.api import PublishedRun


class SplitSummary(Record):
    window: str
    transactions: int
    fraud_transactions: int
    start_seconds: float
    end_seconds: float


class CircuitSummary(Record):
    name: str
    width: int
    depth: int
    transpiled_depth: int
    two_qubit_gates: int


class KernelSummary(Record):
    name: str
    matrix: list[list[Probability]]
    classes: list[Literal[0, 1]] = Field(default_factory=list)
    concentration: list[Trend]
    alignment: float


class BenchmarkPolicy(Record):
    routing_budget: Probability
    selected: bool
    metrics: OperatingMetrics
    test_roc_recall_at_fpr_cap: Probability
    test_routed_share: Probability
    test_cost_inr: float
    precision_recall: PrecisionRecallCurve


class ShotSummary(Record):
    shots: int
    depolarization: Probability
    kernel_rmse: float
    recall: Probability
    mean_review_flips: float


class NoiseSummary(Record):
    seed: int
    paired_rows: int
    ideal_recall: Probability
    scenarios: list[ShotSummary]


class RunEvidence(Record):
    mode: Literal["live"] = "live"
    run: PublishedRun
    test_transactions: int
    test_fraud: int
    validation_fpr_cap: Probability
    splits: list[SplitSummary]
    reducer: str
    qubits: list[str]
    explained_variance: list[Probability]
    benchmark: list[BenchmarkPolicy]
    circuits: list[CircuitSummary]
    kernel: KernelSummary | None
    hqnn_gradients: list[Trend]
    noise: NoiseSummary | None = None
