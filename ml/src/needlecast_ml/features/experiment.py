"""Fit matched ULB transforms and select one reducer configuration on validation."""

import hashlib
import platform
from math import isclose
from pathlib import Path
from typing import Annotated, Literal, Self

import numpy as np
import sklearn
from pydantic import Field, model_validator
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score

from needlecast_ml.data.leakage import assert_fit_on_train
from needlecast_ml.data.loaders import ULB_COLUMNS
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.artifacts import Probability, Record
from needlecast_ml.evaluation.baseline_report import Checksum, MatchedBaselineReport
from needlecast_ml.features.reduction import FrozenTransform, ReducerName, fit_reducer

METHODS: tuple[ReducerName, ...] = ("pca", "mutual_information", "autoencoder")
FEATURE_NAMES = ULB_COLUMNS[1:-1]


class Evaluation(Record):
    schema_id: Checksum
    transform: FrozenTransform
    qubit_map: list[str]
    validation_average_precision: Probability
    validation_clipping_rate: list[Probability]

    @model_validator(mode="after")
    def verify_schema(self) -> Self:
        if (
            self.schema_id != self.transform.schema_id
            or self.qubit_map != self.transform.qubit_map
            or len(self.validation_clipping_rate) != self.transform.width
        ):
            raise ValueError(
                "Transform ID, qubit mapping, and clipping rates must match its state."
            )
        return self


class Fold(Record):
    seed: int
    train_row_ids: list[int]
    candidates: list[Evaluation]


class Configuration(Record):
    method: ReducerName
    width: int
    mean_validation_average_precision: Probability


class TestClipping(Record):
    seed: int
    schema_id: Checksum
    rates: list[Probability]


class FittedFeatureReport(Record):
    schema_version: Literal[1] = 1
    experiment: Literal["ulb-matched-angle-transforms"] = "ulb-matched-angle-transforms"
    dataset_version: str
    dataset_sha256: Checksum
    split_manifest_sha256: Checksum
    matched_report_sha256: Checksum
    qubit_cap: Annotated[int, Field(ge=1, le=12)]
    input_features: list[str]
    validation_selection_probe: str
    software: dict[str, str]
    configurations: list[Configuration]
    selected: Configuration
    folds: list[Fold]
    selected_test_clipping: list[TestClipping]

    @model_validator(mode="after")
    def verify_folds(self) -> Self:
        if tuple(self.input_features) != FEATURE_NAMES:
            raise ValueError("The report must use the ordered ULB features.")
        scores: dict[tuple[ReducerName, int], list[float]] = {
            (c.method, c.width): [] for c in self.configurations
        }
        if not scores or len(scores) != len(self.configurations):
            raise ValueError("Each reducer and width must have exactly one summary.")
        if not self.folds or len({fold.seed for fold in self.folds}) != len(self.folds):
            raise ValueError("Fit fold seeds must be unique.")
        chosen = self.selected.method, self.selected.width
        clipping = {entry.seed: entry for entry in self.selected_test_clipping}
        if len(clipping) != len(self.selected_test_clipping) or set(clipping) != {
            fold.seed for fold in self.folds
        }:
            raise ValueError("Record one selected clipping diagnostic per fold.")
        for fold in self.folds:
            candidates = {
                (c.transform.reducer.method, c.transform.width): c for c in fold.candidates
            }
            if candidates.keys() != scores.keys() or len(candidates) != len(fold.candidates):
                raise ValueError("Each fit fold must contain the same reducer sweep.")
            if chosen not in candidates or len(set(fold.train_row_ids)) != len(fold.train_row_ids):
                raise ValueError("The selected reducer and unique training IDs must be recorded.")
            for key, candidate in candidates.items():
                if (
                    candidate.transform.input_features != self.input_features
                    or candidate.transform.qubit_cap != self.qubit_cap
                    or candidate.transform.seed != fold.seed
                ):
                    raise ValueError("Each fitted transform must match its report and fold.")
                scores[key].append(candidate.validation_average_precision)
            if (
                clipping[fold.seed].schema_id != candidates[chosen].schema_id
                or len(clipping[fold.seed].rates) != self.selected.width
            ):
                raise ValueError("Test clipping must refer to the selected fitted transform.")
        if any(
            not isclose(
                c.mean_validation_average_precision, float(np.mean(scores[c.method, c.width]))
            )
            for c in self.configurations
        ) or self.selected != min(self.configurations, key=_ranking):
            raise ValueError("Reducer selection must reflect the recorded validation scores.")
        return self


def _ranking(config: Configuration) -> tuple[float, int, str]:
    return -config.mean_validation_average_precision, config.width, config.method


def fit_ulb_transforms(
    csv_path: Path, manifest_path: Path, matched_report_path: Path, *, qubit_cap: int
) -> FittedFeatureReport:
    widths = [width for width in (4, 6, 8, 10) if width <= qubit_cap]
    if not widths or qubit_cap > 12:
        raise ValueError("The ULB reducer sweep requires a qubit cap in [4, 12].")
    dataset, split, manifest_sha256 = load_frozen_ulb(csv_path, manifest_path)
    matched_source = matched_report_path.read_bytes()
    matched = MatchedBaselineReport.model_validate_json(matched_source)
    if (
        matched.split_manifest_sha256 != manifest_sha256
        or matched.dataset.sha256 != dataset.sha256
        or matched.dataset.version != dataset.version
    ):
        raise ValueError("The M02 report must refer to this ULB dataset and split manifest.")

    train_pool = set(split.train.tolist())
    x_validation, y_validation = (
        dataset.features[split.validation],
        dataset.labels[split.validation],
    )
    folds: list[Fold] = []
    configs = [(method, width) for method in METHODS for width in widths]
    scores: dict[tuple[ReducerName, int], list[float]] = {config: [] for config in configs}
    for matched_fold in matched.folds:
        assert_fit_on_train(matched_fold.train_row_ids, train_pool)
        x_train = dataset.features[matched_fold.train_row_ids]
        y_train = dataset.labels[matched_fold.train_row_ids]
        if np.count_nonzero(y_train) != matched_fold.fraud:
            raise ValueError("M02 matched fraud counts do not agree with the fit rows.")
        candidates: list[Evaluation] = []
        for method, width in configs:
            transform = fit_reducer(
                x_train,
                y_train,
                FEATURE_NAMES,
                method=method,
                width=width,
                qubit_cap=qubit_cap,
                seed=matched_fold.seed,
            )
            train_angles = transform.transform(x_train, FEATURE_NAMES)
            reduced = transform.reduce(x_validation, FEATURE_NAMES)
            validation_angles = transform.angle_scaler.transform(reduced)
            probe = LogisticRegression(C=1.0, class_weight="balanced", max_iter=1000).fit(
                train_angles, y_train
            )
            ap = float(
                average_precision_score(y_validation, probe.predict_proba(validation_angles)[:, 1])
            )
            scores[method, width].append(ap)
            candidates.append(
                Evaluation(
                    schema_id=transform.schema_id,
                    transform=transform,
                    qubit_map=transform.qubit_map,
                    validation_average_precision=ap,
                    validation_clipping_rate=transform.angle_scaler.clipping_rates(reduced),
                )
            )
        folds.append(
            Fold(
                seed=matched_fold.seed,
                train_row_ids=matched_fold.train_row_ids,
                candidates=candidates,
            )
        )

    configurations = [
        Configuration(
            method=method, width=width, mean_validation_average_precision=float(np.mean(values))
        )
        for (method, width), values in scores.items()
    ]
    selected = min(configurations, key=_ranking)

    x_test = dataset.features[split.test]
    clipping: list[TestClipping] = []
    for fold in folds:
        winner = next(
            candidate
            for candidate in fold.candidates
            if candidate.transform.reducer.method == selected.method
            and candidate.transform.width == selected.width
        )
        transform = winner.transform
        clipping.append(
            TestClipping(
                seed=fold.seed,
                schema_id=winner.schema_id,
                rates=transform.angle_scaler.clipping_rates(
                    transform.reduce(x_test, FEATURE_NAMES)
                ),
            )
        )
    return FittedFeatureReport(
        dataset_version=dataset.version,
        dataset_sha256=dataset.sha256,
        split_manifest_sha256=manifest_sha256,
        matched_report_sha256=hashlib.sha256(matched_source).hexdigest(),
        qubit_cap=qubit_cap,
        input_features=list(FEATURE_NAMES),
        validation_selection_probe="Logistic regression (C=1, class_weight=balanced)",
        software={
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scikit_learn": sklearn.__version__,
            "platform": platform.platform(),
        },
        configurations=configurations,
        selected=selected,
        folds=folds,
        selected_test_clipping=clipping,
    )
