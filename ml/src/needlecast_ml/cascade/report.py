"""Contracts for a frozen offline cascade and its held-out evidence."""

from math import isclose
from typing import Literal, Self

from pydantic import model_validator

from needlecast_ml.cascade.ensemble import LogisticScore
from needlecast_ml.cascade.policy import Policy
from needlecast_ml.evaluation.artifacts import Probability, Record
from needlecast_ml.evaluation.baseline_report import (
    Amount,
    Checksum,
    Cost,
    CostScenario,
    Count,
    OperatingMetrics,
    PrecisionRecallCurve,
    Window,
)
from needlecast_ml.features.reduction import FrozenTransform


class Fold(Record):
    fit_range: tuple[Count, Count]
    scored_range: tuple[Count, Count]
    xgb_fit_sha256: Checksum
    qsvm_fit_sha256: Checksum
    scored_sha256: Checksum
    scored_fraud: Count
    qsvm_fit_fraud: Count
    fit_end_seconds: Amount
    scored_start_seconds: Amount
    transform_schema: Checksum

    @model_validator(mode="after")
    def verify_order(self) -> Self:
        if not (
            self.fit_range[0] == 0
            and 0 < self.fit_range[1] == self.scored_range[0] < self.scored_range[1]
            and self.fit_end_seconds < self.scored_start_seconds
        ):
            raise ValueError("OOF fold fitting must precede its predictions.")
        return self


class Validation(Record):
    routing_budget: Probability
    policy: Policy
    cost_inr: Amount
    reviews: Count
    routes: Count


class CascadeBundle(Record):
    schema_version: Literal[1]
    seed: Count
    dataset_sha256: Checksum
    split_manifest_sha256: Checksum
    features_sha256: Checksum
    xgboost_sha256: Checksum
    qsvm_sha256: Checksum
    transform: FrozenTransform
    calibration: LogisticScore
    combiner: LogisticScore
    out_of_fold: list[Fold]
    deadline_seconds: Amount
    operating_policy: Validation
    validation_candidates: list[Validation]

    @model_validator(mode="after")
    def verify_policy(self) -> Self:
        if not (
            len(self.out_of_fold) == 3
            and len(self.calibration.coefficients) == 1
            and len(self.combiner.coefficients) == 2
            and self.deadline_seconds > 0
            and self.operating_policy in self.validation_candidates
        ):
            raise ValueError("The bundle requires matched calibration and a frozen policy.")
        return self


class Comparison(Record):
    validation: Validation
    test: OperatingMetrics
    test_roc_recall_at_fpr_cap: Probability
    test_pr_curve: PrecisionRecallCurve
    test_routes: Count
    test_routed_share: Probability
    test_fallbacks: Count
    test_fallback_rate_among_routed: Probability
    test_cost_inr: dict[str, Cost]


class Latency(Record):
    samples: Count
    routes: Count
    fallbacks: Count
    p50_ms: Amount
    p95_ms: Amount
    p99_ms: Amount


class SeedResult(Record):
    seed: Count
    bundle_sha256: Checksum
    selected_budget: Probability
    challenger_budget: Probability | None
    complete_outage_matches_classical: Literal[True]
    options: list[Comparison]
    latency: dict[str, Latency]


class CostModel(Record):
    illustrative_inr_per_ulb_amount_unit: Amount
    scenarios: dict[str, CostScenario]


class CascadeReport(Record):
    schema_version: Literal[1]
    experiment: Literal["ulb-xgboost-qsvm-cascade"]
    dataset_sha256: Checksum
    split_manifest_sha256: Checksum
    features_sha256: Checksum
    kernels_sha256: Checksum
    test_transactions: Count
    test_fraud: Count
    validation_transactions: Count
    validation_fraud: Count
    validation_fpr_cap: Probability
    validation_review_cap: Probability
    selection_routing_cap: Probability
    xgboost_depth: Count
    cost_model: CostModel
    latency_scope: str
    deadline_seconds: Amount
    process_peak_rss_bytes: Count | None
    versions: dict[str, str]
    runs: list[SeedResult]

    @model_validator(mode="after")
    def verify_results(self) -> Self:
        window = Window(transactions=self.test_transactions, fraud=self.test_fraud)
        if len(self.runs) < 5 or len({run.seed for run in self.runs}) != len(self.runs):
            raise ValueError("Results must contain at least five distinct seeds.")
        for run in self.runs:
            budgets = {option.validation.routing_budget for option in run.options}
            if (
                len(budgets) != len(run.options)
                or 0.0 not in budgets
                or run.selected_budget not in budgets
                or run.selected_budget > self.selection_routing_cap
                or (run.challenger_budget is not None and run.challenger_budget not in budgets)
            ):
                raise ValueError("Selected policies must be present for each seed.")
            for result in run.options:
                result.test.verify_counts(window)
                if (
                    result.validation.reviews
                    > int(self.validation_transactions * self.validation_review_cap)
                    or result.validation.routes
                    > int(self.validation_transactions * result.validation.routing_budget)
                    or result.test_fallbacks > result.test_routes
                    or not isclose(
                        result.test_routed_share, result.test_routes / window.transactions
                    )
                ):
                    raise ValueError(
                        "Reported counts must respect the routing and workload constraints."
                    )
        return self
