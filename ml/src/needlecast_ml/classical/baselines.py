"""Fit ULB baselines and evaluate their validation-frozen policies."""

import platform
from dataclasses import dataclass
from pathlib import Path
from typing import NotRequired, TypedDict

import numpy as np
import sklearn
from numpy.typing import NDArray
from sklearn.metrics import average_precision_score, precision_recall_curve

from needlecast_ml.cascade.cost_model import expected_cost
from needlecast_ml.classical.candidates import Candidate, initial_candidates, matched_candidates
from needlecast_ml.data.leakage import assert_fit_on_train
from needlecast_ml.data.loaders import ULB_COLUMNS
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.metrics import frozen_threshold_metrics, select_fpr_threshold

MATCHED_ROWS = 2000
COST_SCENARIOS = {
    "low": {"review_fee": 12.5, "friction": 5.0},
    "reference": {"review_fee": 25.0, "friction": 10.0},
    "high": {"review_fee": 50.0, "friction": 20.0},
}


@dataclass(frozen=True)
class SelectedModel:
    name: str
    seed: int
    candidate: Candidate
    validation: dict[str, float | int]
    threshold: float | None
    validation_trials: list[dict[str, object]]


class BaselineRun(TypedDict):
    model: str
    seed: int
    parameters: dict[str, str | float | int]
    validation_trials: list[dict[str, object]]
    validation: dict[str, float | int]
    validation_threshold: float | None
    test: dict[str, float | int]
    test_pr_curve: dict[str, list[float]]
    test_cost_inr: NotRequired[dict[str, dict[str, float]]]


def matched_training_rows(
    train_rows: NDArray[np.intp], labels: NDArray[np.uint8], seed: int, budget: int = MATCHED_ROWS
) -> NDArray[np.intp]:
    """Keep the training fraud rows and seed the selection of genuine rows."""
    is_fraud = labels[train_rows] == 1
    genuine_positions = np.flatnonzero(~is_fraud)
    genuine_budget = budget - int(is_fraud.sum())
    if not 0 < genuine_budget <= len(genuine_positions):
        raise ValueError("Matched budget must keep every training fraud and some genuine rows.")
    chosen = np.random.default_rng(seed).choice(genuine_positions, genuine_budget, replace=False)
    is_fraud[chosen] = True
    return train_rows[is_fraud]


def fit_baselines(
    csv_path: Path, manifest_path: Path, *, fpr_limit: float, matched: bool = False
) -> dict[str, object]:
    """Fit on train, select on validation, then score held-out test for all five seeds."""
    if not 0 <= fpr_limit < 1:
        raise ValueError("The validation false-positive rate cap must be in [0, 1).")
    try:
        import xgboost
    except ModuleNotFoundError as error:
        if error.name != "xgboost":
            raise
        raise ValueError("Install ml/requirements/classical.txt to run the baselines.") from error

    dataset, split, manifest_sha256 = load_frozen_ulb(csv_path, manifest_path)
    x_validation, y_validation = (
        dataset.features[split.validation],
        dataset.labels[split.validation],
    )
    seeds = (42, 43, 44, 45, 46)
    finalists: list[SelectedModel] = []
    matched_folds = []
    for seed in seeds:
        rows = split.train
        if matched:
            rows = matched_training_rows(rows, dataset.labels, seed)
            assert_fit_on_train(rows, split.train)
        x_train, y_train = dataset.features[rows], dataset.labels[rows]
        fraud_count = int(np.count_nonzero(y_train))
        candidates = initial_candidates(
            xgboost.XGBClassifier, seed, (len(y_train) - fraud_count) / fraud_count
        )
        if matched:
            matched_folds.append(
                {"seed": seed, "train_row_ids": rows.tolist(), "fraud": fraud_count}
            )
            candidates.update(matched_candidates(seed))
        for name, variants in candidates.items():
            trials: list[dict[str, object]] = []
            validation_scores = []
            validation_ap = []
            for candidate in variants:
                candidate.fit(x_train, y_train)
                scores = candidate.scores(x_validation)
                ap = float(average_precision_score(y_validation, scores))
                validation_scores.append(scores)
                validation_ap.append(ap)
                trials.append({"parameters": candidate.parameters, "average_precision": ap})
            best = int(np.argmax(validation_ap))
            threshold = select_fpr_threshold(y_validation, validation_scores[best], fpr_limit)
            validation = frozen_threshold_metrics(y_validation, validation_scores[best], threshold)
            finalists.append(
                SelectedModel(name, seed, variants[best], validation, threshold, trials)
            )

    x_test, y_test = dataset.features[split.test], dataset.labels[split.test]
    runs: list[BaselineRun] = []
    summary: dict[str, dict[str, dict[str, float]]] = {}
    for finalist in finalists:
        scores = finalist.candidate.scores(x_test)
        precision, recall, _ = precision_recall_curve(y_test, scores, drop_intermediate=True)
        runs.append(
            {
                "model": finalist.name,
                "seed": finalist.seed,
                "parameters": finalist.candidate.parameters,
                "validation_trials": finalist.validation_trials,
                "validation": finalist.validation,
                "validation_threshold": finalist.threshold,
                "test": frozen_threshold_metrics(y_test, scores, finalist.threshold),
                "test_pr_curve": {"precision": precision.tolist(), "recall": recall.tolist()},
            }
        )
        if matched:
            alerts = (
                scores >= finalist.threshold
                if finalist.threshold is not None
                else np.zeros_like(y_test, dtype=bool)
            )
            costs = {}
            for name, scenario in COST_SCENARIOS.items():
                total = expected_cost(y_test, alerts, x_test[:, -1], **scenario)
                costs[name] = {"total": total, "per_transaction": total / len(y_test)}
            runs[-1]["test_cost_inr"] = costs
    for name in dict.fromkeys(run["model"] for run in runs):
        summary[name] = {}
        for metric in ("average_precision", "recall", "false_positive_rate", "f1", "mcc", "alerts"):
            values = [run["test"][metric] for run in runs if run["model"] == name]
            summary[name][metric] = {"mean": float(np.mean(values)), "std": float(np.std(values))}
    report: dict[str, object] = {
        "schema_version": 1,
        "experiment": "ulb-full-data-baselines",
        "dataset": {"version": dataset.version, "sha256": dataset.sha256},
        "split_manifest_sha256": manifest_sha256,
        "features": ULB_COLUMNS[1:-1],
        "positive_class": 1,
        "validation_fpr_limit": fpr_limit,
        "selection": "Maximum validation AP, then maximum recall within the validation FPR cap.",
        "seeds": seeds,
        "windows": {
            "train": {
                "transactions": len(split.train),
                "fraud": int(np.count_nonzero(dataset.labels[split.train])),
            },
            "validation": {
                "transactions": len(y_validation),
                "fraud": int(np.count_nonzero(y_validation)),
            },
            "test": {"transactions": len(y_test), "fraud": int(np.count_nonzero(y_test))},
        },
        "software": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scikit_learn": sklearn.__version__,
            "xgboost": xgboost.__version__,
            "platform": platform.platform(),
        },
        "test_summary": summary,
        "runs": runs,
    }
    if matched:
        report.update(
            experiment="ulb-matched-classical-baselines",
            matched_training_rows=MATCHED_ROWS,
            folds=matched_folds,
            threshold_source="validation",
            score_orientation="higher_is_more_fraud_like",
            cost_assumptions={
                "currency": "INR",
                "inr_per_amount_unit": 1.0,
                "illustrative": True,
                "scenarios": COST_SCENARIOS,
            },
        )
    return report
