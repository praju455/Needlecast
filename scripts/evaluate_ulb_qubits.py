"""Compare 4 and 8 PCA components in the ULB cascade at an equal review workload.

Exploratory: the test window had already been viewed when this comparison was made.
"""

import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

import numpy as np
from needlecast_ml.cascade.policy import Policy
from needlecast_ml.cascade.report import CascadeReport
from needlecast_ml.cascade.training import fit_stages
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.metrics import top_review_mask
from needlecast_ml.features.experiment import FEATURE_NAMES, FittedFeatureReport
from needlecast_ml.quantum.experiment import MAPS
from needlecast_ml.quantum.feature_maps import make_feature_map
from needlecast_ml.quantum.kernels import fidelity, prepare_states
from needlecast_ml.quantum.qsvm import fit_qsvm
from sklearn.metrics import average_precision_score

SEEDS = (42, 43, 44, 45, 46)


def run_seed(csv: Path, manifest: Path, artifacts: Path, seed: int) -> dict:
    dataset, split, split_sha = load_frozen_ulb(csv, manifest)
    features = FittedFeatureReport.model_validate_json(
        (artifacts / "m03-ulb-fitted-features-v1.json").read_bytes()
    )
    kernels = json.loads((artifacts / "m04-ulb-kernels-v1/report.json").read_text())
    report = CascadeReport.model_validate_json(
        (artifacts / "m07-ulb-cascade-v1/report.json").read_bytes()
    )
    if (dataset.sha256, split_sha) != (report.dataset_sha256, report.split_manifest_sha256):
        raise ValueError("The input must match the published ULB data and split.")
    fold = next(fold for fold in features.folds if fold.seed == seed)
    kernel = next(fold for fold in kernels["folds"] if fold["seed"] == seed)
    published = kernel["models"]["qsvm"]["parameters"]
    options = next(run for run in report.runs if run.seed == seed).options
    hybrid = next(o for o in options if o.validation.routing_budget == 0.01)
    screen = next(o for o in options if o.validation.routing_budget == 0)
    band = Policy(
        band=hybrid.validation.policy.band, classical_threshold=None, combined_threshold=None
    )
    rows = np.asarray(fold.train_row_ids)
    labels = dataset.labels[rows]
    tuning = np.asarray(kernels["tuning_validation_row_ids"])
    test, y_test = dataset.features[split.test], dataset.labels[split.test]

    result: dict = {"seed": seed}
    caught: dict[str, set[int]] = {}
    published_blend = None
    for width in (8, 4):
        entry = next(
            c
            for c in fold.candidates
            if c.transform.reducer.method == "pca" and c.transform.width == width
        )
        transform = entry.transform
        angles = transform.transform(dataset.features[rows], FEATURE_NAMES)
        tuning_angles = transform.transform(dataset.features[tuning], FEATURE_NAMES)
        # Each width gets the same tuning grid on the same validation rows.
        trials = []
        for name in MAPS:
            for bandwidth in (0.5, 1.0):
                feature_map = make_feature_map(name, width, bandwidth)
                states, _ = prepare_states(
                    feature_map, angles, schema_id=transform.schema_id, row_ids=rows
                )
                similarity = fidelity(states, states)
                for c in (1.0, 10.0):
                    model = fit_qsvm(
                        similarity,
                        states,
                        rows,
                        feature_map,
                        transform.schema_id,
                        labels=labels,
                        c=c,
                    )
                    scores = model.score(tuning_angles, schema_id=transform.schema_id)
                    ap = float(average_precision_score(dataset.labels[tuning], scores))
                    trials.append((ap, model, (name, bandwidth, c)))
        tuning_ap, qsvm, settings = max(trials, key=lambda trial: trial[0])
        if width == 8 and settings != tuple(published[k] for k in ("map", "bandwidth", "C")):
            raise ValueError("Eight qubits must select the published QSVM settings.")
        stages, _ = fit_stages(
            dataset, split, transform, qsvm, seed=seed, svm_c=settings[2], matched_rows=len(rows)
        )
        if width == 8:
            published_blend = stages.combiner
        raw = stages.raw_classical(test)
        classical = stages.calibration.scores(raw[:, None])
        routed = band.eligible(classical)
        stacked = np.column_stack((raw, stages.raw_quantum(test)))[routed]
        # Both widths get the workload XGBoost creates at its published cutoff.
        reviews = int((classical >= screen.validation.policy.classical_threshold).sum())
        record = {
            "map": settings[0],
            "variance_kept": float(sum(transform.reducer.explained_variance_ratio)),
            "validation_ap": entry.validation_average_precision,
            "qsvm_validation_ap": tuning_ap,
        }
        for key, blend in (("", published_blend), ("refit_", stages.combiner)):
            scores = classical.copy()
            scores[routed] = blend.scores(stacked)
            flags = top_review_mask(scores, reviews) & (y_test == 1)
            caught[f"{key}{width}"] = set(np.flatnonzero(flags).tolist())
            record[f"{key}caught"] = int(flags.sum())
            record[f"{key}test_ap"] = float(average_precision_score(y_test, scores))
        if width == 8 and not np.isclose(record["test_ap"], hybrid.test.average_precision):
            raise ValueError("Eight qubits must reproduce the published cascade.")
        result["reviews"] = reviews
        result[f"q{width}"] = record
    result["extra"] = sorted(caught["4"] - caught["8"])
    result["lost"] = len(caught["8"] - caught["4"])
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("artifacts", type=Path)
    args = parser.parse_args()
    with ProcessPoolExecutor(max_workers=3) as pool:
        runs = list(pool.map(partial(run_seed, args.csv, args.manifest, args.artifacts), SEEDS))
    # Publish only how many different payments made the difference, not which rows they are.
    extra = {row for run in runs for row in run.pop("extra")}
    print(
        json.dumps(
            {
                "test_fraud": 75,
                "distinct_extra_frauds": len(extra),
                "runs": runs,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
