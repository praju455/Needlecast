"""Evaluate five frozen XGBoost and QSVM cascade policies on the full ULB test window."""

import hashlib
import json
import platform
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

import numpy as np
import sklearn
import xgboost
from numpy.typing import NDArray
from sklearn.metrics import precision_recall_curve

from needlecast_ml.cascade.cost_model import expected_cost
from needlecast_ml.cascade.policy import decide
from needlecast_ml.cascade.report import CascadeBundle, CascadeReport
from needlecast_ml.cascade.search import (
    FPR_CAP,
    REVIEW_CAP,
    SELECTED_ROUTING_CAP,
    Candidate,
    select_policies,
)
from needlecast_ml.cascade.training import XGB_DEPTH, Scorers, fit_stages
from needlecast_ml.classical.baselines import COST_SCENARIOS
from needlecast_ml.data.leakage import assert_fit_on_train
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.metrics import binary_metrics, decision_metrics
from needlecast_ml.features.experiment import FittedFeatureReport
from needlecast_ml.quantum.qsvm import QuantumSVM

DEADLINE_SECONDS = 0.02
LATENCY_SAMPLE = 512
ROUTED_LATENCY_SAMPLE = 64


@dataclass(frozen=True)
class Fitted:
    seed: int
    stages: Scorers
    options: list[Candidate]
    selected: Candidate
    challenger: Candidate | None
    bundle_sha256: str


def _write_json(path: Path, payload: object) -> str:
    content = (json.dumps(payload, allow_nan=False, sort_keys=True) + "\n").encode()
    path.write_bytes(content)
    return hashlib.sha256(content).hexdigest()


def _peak_rss() -> int | None:
    try:
        import resource
    except ImportError:
        return None
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return rss if platform.system() == "Darwin" else rss * 1024


def _stage_scores(
    stages: Scorers, inputs: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    raw = stages.raw_classical(inputs)
    return raw, stages.calibration.scores(raw[:, None])


def _validation_record(candidate: Candidate) -> dict[str, object]:
    return {
        "routing_budget": candidate.budget,
        "policy": candidate.policy.model_dump(),
        "cost_inr": candidate.validation_cost,
        "reviews": candidate.validation_reviews,
        "routes": candidate.validation_routes,
    }


def _evaluate(
    candidate: Candidate,
    classical: NDArray[np.float64],
    combined: NDArray[np.float64],
    labels: NDArray[np.uint8],
    amounts: NDArray[np.float64],
) -> dict[str, object]:
    policy = candidate.policy
    scores, flags = policy.apply(classical, combined)
    precision, recall, _ = precision_recall_curve(labels, scores, drop_intermediate=True)
    eligible = policy.eligible(classical)
    fallbacks = eligible & ~np.isfinite(combined)
    costs = {
        name: expected_cost(labels, flags, amounts, **scenario)
        for name, scenario in COST_SCENARIOS.items()
    }
    return {
        "validation": _validation_record(candidate),
        "test": decision_metrics(labels, scores, flags),
        "test_roc_recall_at_fpr_cap": binary_metrics(
            labels, scores, threshold=0.5, fpr_limit=FPR_CAP
        )["recall_at_fixed_fpr"],
        "test_pr_curve": {"precision": precision.tolist(), "recall": recall.tolist()},
        "test_routes": int(eligible.sum()),
        "test_routed_share": float(eligible.mean()),
        "test_fallbacks": int(fallbacks.sum()),
        "test_fallback_rate_among_routed": float(fallbacks.sum() / eligible.sum())
        if eligible.any()
        else 0.0,
        "test_cost_inr": {
            name: {"total": value, "per_transaction": value / len(labels)}
            for name, value in costs.items()
        },
    }


def _latency(
    fitted: Fitted, inputs: NDArray[np.float64], routed_ids: NDArray[np.intp]
) -> dict[str, object]:
    stages = fitted.stages
    stream = np.linspace(0, len(inputs) - 1, min(len(inputs), LATENCY_SAMPLE), dtype=int)
    targeted = routed_ids[
        np.linspace(0, len(routed_ids) - 1, min(len(routed_ids), ROUTED_LATENCY_SAMPLE), dtype=int)
    ]
    methods = [
        ("classical_stream", fitted.options[0], stream),
        ("selected_stream", fitted.selected, stream),
    ]
    if fitted.challenger is not None:
        methods.extend(
            (
                ("challenger_stream", fitted.challenger, stream),
                ("challenger_routed_sample", fitted.challenger, targeted),
            )
        )
    results: dict[str, object] = {}
    for name, candidate, sample in methods:
        if not len(sample):
            continue
        times, routes, fallbacks = [], 0, 0
        for iteration, index in enumerate(np.r_[sample[0], sample]):
            row = inputs[index : index + 1]
            start = perf_counter()
            raw, calibrated = _stage_scores(stages, row)
            decision = decide(
                candidate.policy,
                float(calibrated[0]),
                float(raw[0]),
                stages.combiner,
                lambda: float(stages.raw_quantum(row)[0]),
                deadline_seconds=DEADLINE_SECONDS,
            )
            if iteration:  # Exclude the first score used to warm the path.
                times.append((perf_counter() - start) * 1000)
                routes += decision.route != "classical"
                fallbacks += decision.route == "fallback"
        q50, q95, q99 = np.percentile(times, [50, 95, 99])
        results[name] = {
            "samples": len(sample),
            "routes": routes,
            "fallbacks": fallbacks,
            "p50_ms": float(q50),
            "p95_ms": float(q95),
            "p99_ms": float(q99),
        }
    return results


def run_ulb_cascade(
    csv_path: Path, manifest_path: Path, features_path: Path, kernels_path: Path, output: Path
) -> dict[str, object]:
    dataset, split, split_sha = load_frozen_ulb(csv_path, manifest_path)
    feature_bytes = features_path.read_bytes()
    feature_sha = hashlib.sha256(feature_bytes).hexdigest()
    features = FittedFeatureReport.model_validate_json(feature_bytes)
    kernel_bytes = kernels_path.read_bytes()
    kernels = json.loads(kernel_bytes)
    if (
        features.dataset_sha256 != dataset.sha256
        or features.split_manifest_sha256 != split_sha
        or kernels["dataset_sha256"] != dataset.sha256
        or kernels["split_manifest_sha256"] != split_sha
        or kernels["features_sha256"] != feature_sha
    ):
        raise ValueError("M03 and M04 artifacts must match the exact frozen ULB split.")
    kernel_folds = {fold["seed"]: fold for fold in kernels["folds"]}
    if set(kernel_folds) != {fold.seed for fold in features.folds} or len(kernel_folds) < 5:
        raise ValueError("M03 and M04 must contain the same five or more seeds.")
    train_ids = set(split.train.tolist())
    validation, y_val = dataset.features[split.validation], dataset.labels[split.validation]
    fitted: list[Fitted] = []
    for fold in features.folds:
        seed = fold.seed
        chosen = next(
            entry
            for entry in fold.candidates
            if entry.transform.reducer.method == features.selected.method
            and entry.transform.width == features.selected.width
        )
        kernel = kernel_folds[seed]
        model = kernel["models"]["qsvm"]
        qs_path = kernels_path.parent / f"qsvm-seed-{seed}.npz"
        qs_bytes = qs_path.read_bytes()
        if (
            kernel["schema_id"] != chosen.schema_id
            or kernel["train_row_ids"] != fold.train_row_ids
            or hashlib.sha256(qs_bytes).hexdigest() != model["asset"]["sha256"]
        ):
            raise ValueError(f"M04 model provenance does not match seed {seed}.")
        qsvm = QuantumSVM.load(qs_path)
        assert_fit_on_train(fold.train_row_ids, train_ids)
        assert_fit_on_train(qsvm.support_row_ids, set(fold.train_row_ids))
        if (
            qsvm.schema_id != chosen.schema_id
            or qsvm.feature_map.fingerprint != model["parameters"]["map_fingerprint"]
        ):
            raise ValueError(f"The QSVM map or transform differs for seed {seed}.")
        stages, provenance = fit_stages(
            dataset,
            split,
            chosen.transform,
            qsvm,
            seed=seed,
            svm_c=float(model["parameters"]["C"]),
            matched_rows=len(fold.train_row_ids),
        )
        raw, classical = _stage_scores(stages, validation)
        combined = stages.combiner.scores(np.column_stack((raw, stages.raw_quantum(validation))))
        options, selected, challenger = select_policies(
            classical, combined, y_val, validation[:, -1]
        )
        seed_dir = output / f"seed-{seed}"
        seed_dir.mkdir()
        xgb_path = seed_dir / "xgboost.json"
        stages.screen.save_model(xgb_path)
        (seed_dir / "qsvm.npz").write_bytes(qs_bytes)
        restored = xgboost.XGBClassifier(n_jobs=2)
        restored.load_model(xgb_path)
        np.testing.assert_array_equal(
            restored.predict_proba(validation[:32]), stages.screen.predict_proba(validation[:32])
        )
        bundle = CascadeBundle.model_validate(
            {
                "schema_version": 1,
                "seed": seed,
                "dataset_sha256": dataset.sha256,
                "split_manifest_sha256": split_sha,
                "features_sha256": feature_sha,
                "xgboost_sha256": hashlib.sha256(xgb_path.read_bytes()).hexdigest(),
                "qsvm_sha256": model["asset"]["sha256"],
                "transform": chosen.transform.model_dump(),
                "calibration": stages.calibration.model_dump(),
                "combiner": stages.combiner.model_dump(),
                "out_of_fold": provenance,
                "deadline_seconds": DEADLINE_SECONDS,
                "operating_policy": _validation_record(selected),
                "validation_candidates": [_validation_record(option) for option in options],
            }
        )
        bundle_sha = _write_json(seed_dir / "policy.json", bundle.model_dump())
        fitted.append(Fitted(seed, stages, options, selected, challenger, bundle_sha))

    # Each candidate and all policy files are frozen before any test scoring.
    test, y_test = dataset.features[split.test], dataset.labels[split.test]
    runs = []
    for model_run in fitted:
        raw, classical = _stage_scores(model_run.stages, test)
        eligible = np.logical_or.reduce(
            [option.policy.eligible(classical) for option in model_run.options]
        )
        combined = np.full(len(test), np.nan)
        if eligible.any():
            quantum = model_run.stages.raw_quantum(test[eligible])
            combined[eligible] = model_run.stages.combiner.scores(
                np.column_stack((raw[eligible], quantum))
            )
        all_unavailable = np.full(len(test), np.nan)
        _, baseline_flags = model_run.options[0].policy.apply(classical, all_unavailable)
        fallback_matches = all(
            np.array_equal(option.policy.apply(classical, all_unavailable)[1], baseline_flags)
            for option in model_run.options
        )
        if not fallback_matches:
            raise ValueError("Quantum outage decisions must match the standalone classical policy.")
        challenger = model_run.challenger
        routed_ids = (
            np.flatnonzero(challenger.policy.eligible(classical))
            if challenger is not None
            else np.array([], dtype=int)
        )
        runs.append(
            {
                "seed": model_run.seed,
                "bundle_sha256": model_run.bundle_sha256,
                "selected_budget": model_run.selected.budget,
                "challenger_budget": challenger.budget if challenger is not None else None,
                "complete_outage_matches_classical": fallback_matches,
                "options": [
                    _evaluate(option, classical, combined, y_test, test[:, -1])
                    for option in model_run.options
                ],
                "latency": _latency(model_run, test, routed_ids),
            }
        )
    return CascadeReport.model_validate(
        {
            "schema_version": 1,
            "experiment": "ulb-xgboost-qsvm-cascade",
            "dataset_sha256": dataset.sha256,
            "split_manifest_sha256": split_sha,
            "features_sha256": feature_sha,
            "kernels_sha256": hashlib.sha256(kernel_bytes).hexdigest(),
            "test_transactions": len(test),
            "test_fraud": int(y_test.sum()),
            "validation_transactions": len(validation),
            "validation_fraud": int(y_val.sum()),
            "validation_fpr_cap": FPR_CAP,
            "validation_review_cap": REVIEW_CAP,
            "selection_routing_cap": SELECTED_ROUTING_CAP,
            "xgboost_depth": XGB_DEPTH,
            "cost_model": {
                "illustrative_inr_per_ulb_amount_unit": 1.0,
                "scenarios": COST_SCENARIOS,
            },
            "latency_scope": "CPU single-row scoring including transforms, policy and simulated quantum when routed",
            "deadline_seconds": DEADLINE_SECONDS,
            "process_peak_rss_bytes": _peak_rss(),
            "versions": {
                "python": platform.python_version(),
                "platform": platform.platform(),
                "numpy": np.__version__,
                "scikit_learn": sklearn.__version__,
                "xgboost": xgboost.__version__,
            },
            "runs": runs,
        }
    ).model_dump()
