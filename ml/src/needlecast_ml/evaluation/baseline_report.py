"""Validate the offline matched-baseline report independently of serving artifacts."""

from math import isclose
from typing import Annotated, Literal, Self, get_args

from pydantic import Field, StrictInt, model_validator

from needlecast_ml.data.loaders import ULB_COLUMNS
from needlecast_ml.evaluation.artifacts import Probability, Record

ModelName = Literal[
    "logistic_regression",
    "xgboost",
    "random_forest",
    "rbf_svm",
    "random_fourier_features",
    "isolation_forest",
    "mlp",
]
Scenario = Literal["low", "reference", "high"]
Count = Annotated[StrictInt, Field(ge=0)]
Amount = Annotated[float, Field(ge=0)]
Checksum = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
Parameters = dict[str, str | int | float]


class Snapshot(Record):
    version: str
    sha256: Checksum


class Window(Record):
    transactions: Count
    fraud: Count

    @model_validator(mode="after")
    def require_both_classes(self) -> Self:
        if not 0 < self.fraud < self.transactions:
            raise ValueError("Each window needs both classes.")
        return self


class Windows(Record):
    train: Window
    validation: Window
    test: Window


class Fold(Record):
    seed: Count
    train_row_ids: list[Count]
    fraud: Count


class Trial(Record):
    parameters: Parameters
    average_precision: Probability


class OperatingMetrics(Record):
    average_precision: Probability
    recall: Probability
    false_positive_rate: Probability
    f1: Probability
    mcc: Annotated[float, Field(ge=-1, le=1)]
    alerts: Count
    true_positives: Count
    false_positives: Count
    false_negatives: Count
    true_negatives: Count

    def verify_counts(self, window: Window) -> None:
        tp, fp, fn, tn = (
            self.true_positives,
            self.false_positives,
            self.false_negatives,
            self.true_negatives,
        )
        if tp + fn != window.fraud or fp + tn != window.transactions - window.fraud:
            raise ValueError("Confusion counts do not match the recorded window.")
        if (
            self.alerts != tp + fp
            or not isclose(self.recall, tp / window.fraud)
            or not isclose(self.false_positive_rate, fp / (window.transactions - window.fraud))
        ):
            raise ValueError("Alert metrics do not match the confusion counts.")


class PrecisionRecallCurve(Record):
    precision: Annotated[list[Probability], Field(min_length=2)]
    recall: Annotated[list[Probability], Field(min_length=2)]

    @model_validator(mode="after")
    def verify_alignment(self) -> Self:
        if len(self.precision) != len(self.recall):
            raise ValueError("Precision–recall points must be aligned.")
        return self


class Cost(Record):
    total: Amount
    per_transaction: Amount


class CostScenario(Record):
    review_fee: Amount
    friction: Amount


class CostAssumptions(Record):
    currency: Literal["INR"]
    inr_per_amount_unit: Amount
    illustrative: Literal[True]
    scenarios: dict[Scenario, CostScenario]


class Summary(Record):
    mean: float
    std: Amount


class MatchedRun(Record):
    model: ModelName
    seed: Count
    parameters: Parameters
    validation_trials: Annotated[list[Trial], Field(min_length=1)]
    validation: OperatingMetrics
    validation_threshold: Probability | None
    test: OperatingMetrics
    test_pr_curve: PrecisionRecallCurve
    test_cost_inr: dict[Scenario, Cost]


class MatchedBaselineReport(Record):
    schema_version: Literal[1]
    experiment: Literal["ulb-matched-classical-baselines"]
    dataset: Snapshot
    split_manifest_sha256: Checksum
    features: list[str]
    positive_class: Literal[1]
    validation_fpr_limit: Probability
    selection: str
    seeds: Annotated[list[Count], Field(min_length=5)]
    windows: Windows
    software: dict[str, str]
    test_summary: dict[ModelName, dict[str, Summary]]
    runs: list[MatchedRun]
    matched_training_rows: Count
    folds: list[Fold]
    threshold_source: Literal["validation"]
    score_orientation: Literal["higher_is_more_fraud_like"]
    cost_assumptions: CostAssumptions

    @model_validator(mode="after")
    def verify_comparison(self) -> Self:
        if tuple(self.features) != ULB_COLUMNS[1:-1]:
            raise ValueError("Matched runs must use the same ordered ULB predictors.")
        seeds, model_names = set(self.seeds), set(get_args(ModelName))
        if len(seeds) != len(self.seeds) or {fold.seed for fold in self.folds} != seeds:
            raise ValueError("Record one fold for each distinct seed.")
        if len(self.folds) != len(seeds) or any(
            len(set(fold.train_row_ids)) != self.matched_training_rows
            or len(fold.train_row_ids) != self.matched_training_rows
            or fold.fraud != self.windows.train.fraud
            or not 0 < fold.fraud < len(fold.train_row_ids)
            for fold in self.folds
        ):
            raise ValueError("Each fold must record unique row IDs and all training frauds.")
        expected = {(model, seed) for model in model_names for seed in seeds}
        if {(run.model, run.seed) for run in self.runs} != expected or len(self.runs) != len(
            expected
        ):
            raise ValueError("Each baseline needs one run per seed.")
        if set(self.test_summary) != model_names:
            raise ValueError("Every baseline needs a test summary.")

        scenarios = {"low", "reference", "high"}
        if set(self.cost_assumptions.scenarios) != scenarios:
            raise ValueError("Record all three cost scenarios.")
        for run in self.runs:
            trial = max(run.validation_trials, key=lambda candidate: candidate.average_precision)
            if run.parameters != trial.parameters or not isclose(
                run.validation.average_precision, trial.average_precision
            ):
                raise ValueError("Selected parameters must match the best validation trial.")
            run.validation.verify_counts(self.windows.validation)
            run.test.verify_counts(self.windows.test)
            if run.validation.false_positive_rate > self.validation_fpr_limit:
                raise ValueError("Validation FPR exceeds its frozen cap.")
            if run.validation_threshold is None and (run.validation.alerts or run.test.alerts):
                raise ValueError("A no-alert threshold cannot generate alerts.")
            if set(run.test_cost_inr) != scenarios or any(
                not isclose(cost.per_transaction, cost.total / self.windows.test.transactions)
                for cost in run.test_cost_inr.values()
            ):
                raise ValueError("Each run needs internally consistent scenario costs.")
        return self
