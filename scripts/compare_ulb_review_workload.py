"""Replay the published ULB policies at equal review workload without refitting."""

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from needlecast_ml.cascade.report import CascadeReport
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.metrics import decision_metrics, top_review_mask
from needlecast_ml.features.experiment import FEATURE_NAMES
from sqlalchemy import create_engine

from backend.app.services.database import RunCatalog, metadata
from backend.app.services.model_bundles import ModelBundles

REPORT = "m07-ulb-cascade-v1/report.json"


@dataclass(frozen=True)
class Replay:
    """Frozen-policy scores for one seed over the published ULB test window."""

    seed: int
    labels: np.ndarray
    amounts: np.ndarray
    classical: np.ndarray
    hybrid: np.ndarray
    classical_flags: np.ndarray
    hybrid_flags: np.ndarray
    routed: int


def replay_policies(csv: Path, manifest: Path, bundle_dir: Path) -> tuple[list[Replay], str, str]:
    """Score the published test window with every saved seed without refitting."""
    dataset, split, split_sha = load_frozen_ulb(csv, manifest)
    dataset_report = CascadeReport.model_validate_json((bundle_dir / REPORT).read_bytes())
    if (dataset.sha256, split_sha) != (
        dataset_report.dataset_sha256,
        dataset_report.split_manifest_sha256,
    ):
        raise ValueError("The ULB rows must match the exact published test window.")

    inputs, labels = dataset.features[split.test], dataset.labels[split.test]
    engine = create_engine("sqlite://")
    replays = []
    try:
        metadata.create_all(engine)
        bundles = ModelBundles(bundle_dir, RunCatalog(engine))
        for run in dataset_report.runs:
            bundle = bundles.publish(f"replay-{run.seed}", REPORT, run.seed, "selected")
            policy, config = bundle.policy, bundle.config
            raw = bundle.classical.predict_proba(inputs)[:, 1]
            classical = config.calibration.scores(raw[:, None])
            routed = policy.eligible(classical)
            combined = np.full(len(inputs), np.nan)
            if routed.any():
                angles = config.transform.transform(inputs[routed], FEATURE_NAMES)
                quantum = bundle.quantum.score(angles, schema_id=bundle.quantum.schema_id)
                combined[routed] = config.combiner.scores(np.column_stack((raw[routed], quantum)))
            hybrid, hybrid_flags = policy.apply(classical, combined)
            baseline_threshold = policy.classical_threshold
            baseline_flags = (
                classical >= baseline_threshold
                if baseline_threshold is not None
                else np.zeros(len(inputs), dtype=bool)
            )
            replays.append(
                Replay(
                    seed=run.seed,
                    labels=labels,
                    amounts=inputs[:, FEATURE_NAMES.index("Amount")],
                    classical=classical,
                    hybrid=hybrid,
                    classical_flags=baseline_flags,
                    hybrid_flags=hybrid_flags,
                    routed=int(routed.sum()),
                )
            )
    finally:
        engine.dispose()
    return replays, dataset.sha256, split_sha


def compare(csv: Path, manifest: Path, bundle_dir: Path) -> dict:
    replays, dataset_sha, split_sha = replay_policies(csv, manifest, bundle_dir)
    results = []
    for run in replays:
        budget = int(run.classical_flags.sum())
        hybrid_flags = top_review_mask(run.hybrid, budget)
        fraud = run.labels == 1
        results.append(
            {
                "seed": run.seed,
                "review_count": budget,
                "classical": decision_metrics(run.labels, run.classical, run.classical_flags),
                "hybrid": decision_metrics(run.labels, run.hybrid, hybrid_flags),
                "fraud_added_to_review": int((fraud & ~run.classical_flags & hybrid_flags).sum()),
                "fraud_removed_from_review": int(
                    (fraud & run.classical_flags & ~hybrid_flags).sum()
                ),
                "routed": run.routed,
            }
        )
    return {
        "evaluation": "Retrospective ULB replay at the frozen XGBoost review count per seed",
        "tie_break": "Earlier row in the frozen test order",
        "dataset_sha256": dataset_sha,
        "split_manifest_sha256": split_sha,
        "test_transactions": len(replays[0].labels),
        "test_fraud": int(replays[0].labels.sum()),
        "runs": results,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("bundle_dir", type=Path)
    args = parser.parse_args()
    print(json.dumps(compare(args.csv, args.manifest, args.bundle_dir), indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
