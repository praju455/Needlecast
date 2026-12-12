"""Replay matched QSVM and RBF-SVM specialists on below-band disagreements."""

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from needlecast_ml.cascade.ensemble import fit_combiner
from needlecast_ml.cascade.report import CascadeReport
from needlecast_ml.classical.baselines import matched_training_rows
from needlecast_ml.data.loaders import UlbDataset
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.data.splits import TimeSplit
from needlecast_ml.evaluation.metrics import decision_metrics, top_review_mask
from needlecast_ml.features.experiment import FEATURE_NAMES
from numpy.typing import NDArray
from scipy.special import expit
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from sqlalchemy import create_engine

from backend.app.services.database import RunCatalog, metadata
from backend.app.services.model_bundles import ModelBundles, PublishedBundle, digest

REPORT = "m07-ulb-cascade-v1/report.json"
REPLACEMENT_FRACTION = 0.25
Scores = NDArray[np.float64]
Mask = NDArray[np.bool_]
Rows = NDArray[np.intp]


@dataclass(frozen=True)
class WindowScores:
    classical: Scores
    published: Scores
    rerouted: Scores
    original_routes: Mask
    routes: Mask
    disagreements: Rows
    specialist_inputs: dict[str, Scores]
    review_budget: int


def score_window(
    bundle: PublishedBundle,
    dataset: UlbDataset,
    rows: Rows,
    locator: Pipeline,
    rbf: SVC,
) -> WindowScores:
    """Assign both kernels the same low-XGBoost, high-logistic transactions."""
    band = bundle.policy.band
    threshold = bundle.policy.classical_threshold
    if band is None or threshold is None:
        raise ValueError("Specialist scoring requires a published hybrid policy.")
    config = bundle.config
    transform = config.transform
    inputs = dataset.features[rows]
    raw = bundle.classical.predict_proba(inputs)[:, 1].astype(float)
    classical = config.calibration.scores(raw[:, None])
    original = bundle.policy.eligible(classical)
    band_rows = np.flatnonzero(original)
    below_band = np.flatnonzero(classical < band[0])
    alternative = locator.predict_proba(inputs[below_band])[:, 1]
    replacements = min(round(REPLACEMENT_FRACTION * len(band_rows)), len(below_band))
    insert = np.argsort(-alternative, kind="stable")[:replacements]
    disagreements = below_band[insert]
    keep_order = np.argsort(classical[band_rows], kind="stable")
    removed = band_rows[keep_order[:replacements]]
    routes = original.copy()
    routes[removed] = False
    routes[disagreements] = True
    if not (routes.sum() == original.sum() and len(disagreements)):
        raise ValueError("The replay requires populated disagreement slots and equal routing load.")

    union = np.flatnonzero(original | routes)
    angles = transform.transform(inputs[union], FEATURE_NAMES)
    qsvm = np.full(len(rows), np.nan)
    qsvm[union] = bundle.quantum.score(angles, schema_id=transform.schema_id)
    combined = np.full(len(rows), np.nan)
    combined[union] = config.combiner.scores(np.column_stack((raw[union], qsvm[union])))
    located = np.column_stack((raw[disagreements], alternative[insert]))
    rbf_scores = expit(
        rbf.decision_function(transform.transform(inputs[disagreements], FEATURE_NAMES))
    )
    return WindowScores(
        classical=classical,
        published=np.where(original, combined, classical),
        rerouted=np.where(routes, combined, classical),
        original_routes=original,
        routes=routes,
        disagreements=disagreements,
        specialist_inputs={
            "classical_scores_only": located,
            "qsvm_specialist": np.column_stack((located, qsvm[disagreements])),
            "rbf_specialist": np.column_stack((located, rbf_scores)),
        },
        review_budget=int((classical >= threshold).sum()),
    )


def describe(
    labels: NDArray[np.uint8],
    scores: Scores,
    reference: Mask,
    routes: Mask,
    review_budget: int,
) -> dict[str, object]:
    flags = top_review_mask(scores, review_budget)
    fraud = labels == 1
    return {
        "test": decision_metrics(labels, scores, flags),
        "test_routes": int(routes.sum()),
        "baseline_misses_routed": int((fraud & ~reference & routes).sum()),
        "fraud_added_vs_xgboost": int((fraud & ~reference & flags).sum()),
        "fraud_removed_vs_xgboost": int((fraud & reference & ~flags).sum()),
    }


def evaluate_seed(bundle: PublishedBundle, dataset: UlbDataset, split: TimeSplit) -> dict:
    seed = bundle.config.seed
    threshold = bundle.policy.classical_threshold
    if threshold is None:
        raise ValueError("The published baseline must have a frozen XGBoost cutoff.")
    test_y = dataset.labels[split.test]
    if bundle.policy.band is None:
        raw = bundle.classical.predict_proba(dataset.features[split.test])[:, 1]
        scores = bundle.config.calibration.scores(raw[:, None])
        reference = scores >= threshold
        baseline = describe(
            test_y, scores, reference, np.zeros_like(reference), int(reference.sum())
        )
        return {"seed": seed, "status": "published policy has no routing", "xgboost": baseline}

    transform = bundle.config.transform
    train_x, train_y = dataset.features[split.train], dataset.labels[split.train]
    locator = make_pipeline(
        StandardScaler(),
        LogisticRegression(C=1.0, class_weight="balanced", max_iter=1000),
    ).fit(train_x, train_y)
    matched = matched_training_rows(split.train, dataset.labels, seed)
    if not np.isin(bundle.quantum.support_row_ids, matched).all():
        raise ValueError("The classical kernel must use the QSVM training sample.")
    rbf = SVC(kernel="rbf", C=1.0, gamma=1 / transform.width, class_weight="balanced").fit(
        transform.transform(dataset.features[matched], FEATURE_NAMES), dataset.labels[matched]
    )

    validation = score_window(bundle, dataset, split.validation, locator, rbf)
    fit_labels = dataset.labels[split.validation][validation.disagreements]
    # The new score models fit historical validation labels only. Test scores are
    # calculated after all combiner parameters are fixed.
    combiners = (
        {
            name: fit_combiner(values, fit_labels)
            for name, values in validation.specialist_inputs.items()
        }
        if np.unique(fit_labels).size == 2
        else {}
    )
    test = score_window(bundle, dataset, split.test, locator, rbf)
    budget = test.review_budget
    reference = top_review_mask(test.classical, budget)
    comparisons = {
        "xgboost": (test.classical, np.zeros_like(reference)),
        "published_hybrid": (test.published, test.original_routes),
        "disagreement_original_combiner": (test.rerouted, test.routes),
    }
    for name, combiner in combiners.items():
        scores = test.rerouted.copy()
        scores[test.disagreements] = combiner.scores(test.specialist_inputs[name])
        comparisons[name] = (scores, test.routes)
    return {
        "seed": seed,
        "status": "evaluated" if combiners else "specialist fit requires both classes",
        "validation_specialist_cases": len(fit_labels),
        "validation_specialist_fraud": int(fit_labels.sum()),
        "test_review_budget": budget,
        "test_specialist_cases": len(test.disagreements),
        "test_specialist_fraud": int(test_y[test.disagreements].sum()),
        "combiner_parameters": {name: model.model_dump() for name, model in combiners.items()},
        "results": {
            name: describe(test_y, scores, reference, routes, budget)
            for name, (scores, routes) in comparisons.items()
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("bundle_dir", type=Path)
    args = parser.parse_args()
    dataset, split, split_sha = load_frozen_ulb(args.csv, args.manifest)
    content = (args.bundle_dir / REPORT).read_bytes()
    report = CascadeReport.model_validate_json(content)
    if (dataset.sha256, split_sha) != (report.dataset_sha256, report.split_manifest_sha256):
        raise ValueError("The input must match the published ULB data and split.")

    engine = create_engine("sqlite://")
    try:
        metadata.create_all(engine)
        bundles = ModelBundles(args.bundle_dir, RunCatalog(engine))
        runs = [
            evaluate_seed(
                bundles.publish(f"disagreement-{run.seed}", REPORT, run.seed, "selected"),
                dataset,
                split,
            )
            for run in report.runs
        ]
    finally:
        engine.dispose()
    print(
        json.dumps(
            {
                "experiment": "Exploratory ULB disagreement specialists",
                "dataset_sha256": dataset.sha256,
                "split_manifest_sha256": split_sha,
                "reference_report_sha256": digest(content),
                "replacement_fraction": REPLACEMENT_FRACTION,
                "test_transactions": report.test_transactions,
                "test_fraud": report.test_fraud,
                "runs": runs,
            },
            indent=2,
            allow_nan=False,
        )
    )


if __name__ == "__main__":
    main()
