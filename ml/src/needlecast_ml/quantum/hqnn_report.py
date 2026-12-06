"""Versioned report for the matched hybrid and classical neural experiments."""

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from needlecast_ml.evaluation.artifacts import Probability, Record
from needlecast_ml.evaluation.baseline_report import Checksum

Architecture = Literal["hqnn", "mlp"]
LossName = Literal["weighted_bce", "weighted_focal"]
NonNegative = Annotated[float, Field(ge=0)]


class Epoch(Record):
    epoch: int
    mean_training_loss: NonNegative
    validation_average_precision: Probability


class GradientSummary(Record):
    parameter_count: Annotated[int, Field(gt=0)]
    update_count: Annotated[int, Field(gt=1)]
    mean_parameter_variance: NonNegative
    mean_l2_norm: NonNegative


class NeuralRun(Record):
    seed: int
    transform_schema_id: Checksum
    train_row_ids: list[int]
    architecture: Architecture
    loss: LossName
    best_epoch: int
    epoch_history: list[Epoch]
    gradients: dict[str, GradientSummary]
    training_seconds: NonNegative
    validation_threshold: Probability | None
    validation: dict[str, float | int]
    test: dict[str, float | int]
    test_roc_recall_at_fpr_cap: Probability
    test_pr_curve: dict[str, list[Probability]]
    weights_file: Annotated[str, Field(pattern=r"^(hqnn|mlp)-weighted_(bce|focal)-seed-\d+\.npz$")]
    weights_sha256: Checksum


class HQNNReport(Record):
    schema_version: Literal[1] = 1
    experiment: Literal["ulb-matched-neural-networks"] = "ulb-matched-neural-networks"
    dataset_sha256: Checksum
    split_manifest_sha256: Checksum
    features_sha256: Checksum
    validation_fpr_limit: Probability
    test_transactions: int
    test_fraud: int
    protocol: dict[str, object]
    software: dict[str, str]
    runs: list[NeuralRun]

    @model_validator(mode="after")
    def verify_matched_runs(self) -> Self:
        conditions = {
            ("hqnn", "weighted_bce"),
            ("hqnn", "weighted_focal"),
            ("mlp", "weighted_bce"),
            ("mlp", "weighted_focal"),
        }
        seeds = {run.seed for run in self.runs}
        if len(seeds) < 5 or len(self.runs) != len(seeds) * len(conditions):
            raise ValueError("Record all four matched conditions for at least five seeds.")
        for seed in seeds:
            folds = [run for run in self.runs if run.seed == seed]
            if {(run.architecture, run.loss) for run in folds} != conditions or any(
                run.train_row_ids != folds[0].train_row_ids
                or run.transform_schema_id != folds[0].transform_schema_id
                for run in folds
            ):
                raise ValueError("Each seed needs identical ordered fit rows across conditions.")
        for run in self.runs:
            expected_layers = (
                {"encoder", "quantum_1", "quantum_2", "head"}
                if run.architecture == "hqnn"
                else {"encoder", "classical_hidden", "head"}
            )
            if set(run.gradients) != expected_layers or sum(
                summary.parameter_count for summary in run.gradients.values()
            ) != self.protocol.get("trainable_parameters_per_model"):
                raise ValueError(
                    "Each model layer needs gradient diagnostics and the matched budget."
                )
            peak = max(run.epoch_history, key=lambda epoch: epoch.validation_average_precision)
            if peak.epoch != run.best_epoch:
                raise ValueError("The retained epoch must follow validation average precision.")
            if (
                run.validation["false_positive_rate"] > self.validation_fpr_limit
                or run.test["true_positives"] + run.test["false_negatives"] != self.test_fraud
                or run.test["true_negatives"] + run.test["false_positives"]
                != self.test_transactions - self.test_fraud
            ):
                raise ValueError(
                    "Operating metrics must match the frozen threshold and test population."
                )
        return self
