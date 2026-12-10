"""Evaluate validation-selected QSVM routing and score blends at equal ULB workload."""

import argparse
import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Literal

import numpy as np
from needlecast_ml.cascade.policy import Policy
from needlecast_ml.cascade.report import CascadeReport
from needlecast_ml.classical.baselines import matched_training_rows
from needlecast_ml.data.loaders import UlbDataset
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.data.splits import TimeSplit
from needlecast_ml.evaluation.metrics import decision_metrics, top_review_mask
from needlecast_ml.features.experiment import FEATURE_NAMES
from numpy.typing import NDArray
from scipy.special import expit, logit
from sklearn.metrics import average_precision_score
from sklearn.svm import SVC
from sqlalchemy import create_engine

from backend.app.services.database import RunCatalog, metadata
from backend.app.services.model_bundles import ModelBundles, PublishedBundle, digest

REPORT = "m07-ulb-cascade-v1/report.json"
ROUTING_BUDGET = 0.01
BAND_OFFSETS = (0.0, 0.25, 0.5, 0.75, 0.9, 1.0, 1.1, 1.25, 1.5)
BLEND_WEIGHTS = (0.125, 0.25, 0.5, 1.0, 2.0)
Scores = NDArray[np.float64]
Band = tuple[float, float] | None
Method = Literal["original", "qsvm", "rbf"]


@dataclass(frozen=True)
class Ranker:
    band: Band
    method: Method = "original"
    weight: float = 0.0
    center: float = 0.0
    spread: float = 1.0

    def mask(self, scores: Scores) -> NDArray[np.bool_]:
        policy = Policy(band=self.band, classical_threshold=None, combined_threshold=None)
        return policy.eligible(scores)

    def rank(self, data: "StageScores") -> tuple[Scores, NDArray[np.bool_]]:
        routed = self.mask(data.classical)
        scores = data.classical.copy()
        if self.method == "original":
            scores[routed] = data.combined[routed]
        else:
            margin = data.qsvm_margin if self.method == "qsvm" else data.rbf_margin
            adjustment = self.weight * (margin[routed] - self.center) / self.spread
            scores[routed] = expit(logit(scores[routed].clip(1e-7, 1 - 1e-7)) + adjustment)
        return scores, routed


@dataclass(frozen=True)
class StageScores:
    classical: Scores
    combined: Scores
    qsvm_margin: Scores
    rbf_margin: Scores


def classical_scores(bundle: PublishedBundle, inputs: Scores) -> tuple[Scores, Scores]:
    raw = bundle.classical.predict_proba(inputs)[:, 1].astype(float)
    return raw, bundle.config.calibration.scores(raw[:, None])


def score_stages(
    bundle: PublishedBundle,
    rbf: SVC,
    inputs: Scores,
    raw: Scores,
    classical: Scores,
    rankers: list[Ranker],
) -> StageScores:
    combined, qsvm_margin, rbf_margin = (np.full(len(inputs), np.nan) for _ in range(3))
    routed = np.zeros(len(inputs), dtype=bool)
    for ranker in rankers:
        routed |= ranker.mask(classical)
    if routed.any():
        transform = bundle.config.transform
        angles = transform.transform(inputs[routed], FEATURE_NAMES)
        quantum = bundle.quantum.score(angles, schema_id=transform.schema_id)
        qsvm_margin[routed] = logit(quantum.clip(1e-7, 1 - 1e-7))
        rbf_margin[routed] = rbf.decision_function(angles)
        combined[routed] = bundle.config.combiner.scores(np.column_stack((raw[routed], quantum)))
    return StageScores(classical, combined, qsvm_margin, rbf_margin)


def routing_bands(scores: Scores, threshold: float, published: Band) -> list[Band]:
    ordered = np.sort(scores)
    anchor = int(np.searchsorted(ordered, threshold, side="left"))
    size = int(len(ordered) * ROUTING_BUDGET)
    bands = [published] if published is not None else []
    for offset in BAND_OFFSETS:
        start = min(max(anchor - round(offset * size), 0), len(ordered) - size)
        lo, hi = float(ordered[start]), float(ordered[start + size - 1])
        # Score ties at a boundary must not expand the validation routing budget.
        left = np.searchsorted(ordered, lo, side="left")
        right = np.searchsorted(ordered, hi, side="right")
        if right - left > size:
            right = np.searchsorted(ordered, hi, side="left")
            if not 0 < right - left <= size:
                continue
            hi = float(ordered[right - 1])
        if (lo, hi) not in bands:
            bands.append((lo, hi))
    return bands


def blends(band: Band, method: Method, data: StageScores) -> list[Ranker]:
    if band is None:
        return [Ranker(None)]
    template = Ranker(band, method)
    margin = data.qsvm_margin if method == "qsvm" else data.rbf_margin
    lower, center, upper = np.quantile(margin[template.mask(data.classical)], [0.25, 0.5, 0.75])
    spread = float(upper - lower)
    if spread <= 1e-9:
        return [Ranker(None)]
    return [Ranker(band, method, weight, float(center), spread) for weight in BLEND_WEIGHTS]


def select(
    candidates: list[Ranker],
    data: StageScores,
    labels: NDArray[np.uint8],
    budget: int,
) -> Ranker:
    def objective(candidate: Ranker) -> tuple[int, float, int]:
        scores, routed = candidate.rank(data)
        flags = top_review_mask(scores, budget)
        return (
            int(labels[flags].sum()),
            float(average_precision_score(labels, scores)),
            -int(routed.sum()),
        )

    return max(candidates, key=objective)


def run_seed(bundle: PublishedBundle, dataset: UlbDataset, split: TimeSplit) -> dict:
    seed = bundle.config.seed
    threshold = bundle.policy.classical_threshold
    if threshold is None:
        raise ValueError("The published XGBoost policy must have an active review threshold.")
    base, published = Ranker(None), Ranker(bundle.policy.band)
    transform = bundle.config.transform
    rows = matched_training_rows(split.train, dataset.labels, seed)
    if not np.isin(bundle.quantum.support_row_ids, rows).all():
        raise ValueError("The reproduced training sample must contain the QSVM support rows.")
    rbf = SVC(kernel="rbf", gamma=1 / transform.width, C=1.0, class_weight="balanced")
    rbf.fit(transform.transform(dataset.features[rows], FEATURE_NAMES), dataset.labels[rows])

    validation = dataset.features[split.validation]
    labels = dataset.labels[split.validation]
    raw, classical = classical_scores(bundle, validation)
    budget = int((classical >= threshold).sum())
    bands = routing_bands(classical, threshold, published.band)
    val_data = score_stages(
        bundle, rbf, validation, raw, classical, [Ranker(band) for band in bands]
    )
    routing = select([Ranker(band) for band in bands], val_data, labels, budget)
    fusion = select(blends(published.band, "qsvm", val_data), val_data, labels, budget)
    joint = select(
        [ranker for band in bands for ranker in blends(band, "qsvm", val_data)],
        val_data,
        labels,
        budget,
    )
    control = select(blends(joint.band, "rbf", val_data), val_data, labels, budget)
    options = {
        "xgboost": base,
        "published_hybrid": published,
        "qsvm_fusion_only": fusion,
        "qsvm_routing_only": routing,
        "qsvm_routing_and_fusion": joint,
        "same_band_rbf_control": control,
    }

    # Only the frozen rankers are evaluated on test. Its workload uses the original
    # XGBoost cutoff and its scores alone, so test labels do not set the budget.
    test = dataset.features[split.test]
    test_labels = dataset.labels[split.test]
    raw_test, classical_test = classical_scores(bundle, test)
    test_budget = int((classical_test >= threshold).sum())
    test_data = score_stages(bundle, rbf, test, raw_test, classical_test, list(options.values()))
    reference = top_review_mask(classical_test, test_budget)
    results = {}
    for name, ranker in options.items():
        val_scores, val_routes = ranker.rank(val_data)
        val_flags = top_review_mask(val_scores, budget)
        scores, routes = ranker.rank(test_data)
        flags = top_review_mask(scores, test_budget)
        fraud = test_labels == 1
        results[name] = {
            "ranker": asdict(ranker),
            "validation_fraud_caught": int(labels[val_flags].sum()),
            "validation_routes": int(val_routes.sum()),
            "test": decision_metrics(test_labels, scores, flags),
            "test_routes": int(routes.sum()),
            "missed_fraud_reached": int((fraud & ~reference & routes).sum()),
            "fraud_added": int((fraud & ~reference & flags).sum()),
            "fraud_removed": int((fraud & reference & ~flags).sum()),
        }
    return {
        "seed": seed,
        "validation_review_budget": budget,
        "test_review_budget": test_budget,
        "validation_bands": bands,
        "results": results,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("bundle_dir", type=Path)
    args = parser.parse_args()
    dataset, split, split_sha = load_frozen_ulb(args.csv, args.manifest)
    report_bytes = (args.bundle_dir / REPORT).read_bytes()
    report = CascadeReport.model_validate_json(report_bytes)
    if (dataset.sha256, split_sha) != (report.dataset_sha256, report.split_manifest_sha256):
        raise ValueError("The input must match the published ULB data and split.")

    engine = create_engine("sqlite://")
    try:
        metadata.create_all(engine)
        bundles = ModelBundles(args.bundle_dir, RunCatalog(engine))
        runs = [
            run_seed(
                bundles.publish(f"rerank-{run.seed}", REPORT, run.seed, "selected"), dataset, split
            )
            for run in report.runs
        ]
    finally:
        engine.dispose()
    print(
        json.dumps(
            {
                "experiment": "Exploratory ULB review-workload reranking",
                "dataset_sha256": dataset.sha256,
                "split_manifest_sha256": split_sha,
                "reference_report_sha256": digest(report_bytes),
                "validation_routing_budget": ROUTING_BUDGET,
                "band_offsets": BAND_OFFSETS,
                "blend_weights": BLEND_WEIGHTS,
                "test_transactions": len(split.test),
                "test_fraud": int(dataset.labels[split.test].sum()),
                "runs": runs,
            },
            indent=2,
            allow_nan=False,
        )
    )


if __name__ == "__main__":
    main()
