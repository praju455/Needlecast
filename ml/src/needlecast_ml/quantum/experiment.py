"""Run the matched ULB quantum and classical kernel comparison offline."""

import hashlib
import platform
from collections.abc import Callable
from dataclasses import dataclass
from functools import partial
from pathlib import Path

import numpy as np
import sklearn
from numpy.typing import NDArray
from scipy.special import expit
from sklearn.kernel_approximation import RBFSampler
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, precision_recall_curve
from sklearn.pipeline import make_pipeline
from sklearn.svm import SVC

from needlecast_ml.data.leakage import assert_fit_on_train
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.metrics import (
    binary_metrics,
    frozen_threshold_metrics,
    select_fpr_threshold,
)
from needlecast_ml.features.experiment import FEATURE_NAMES, FittedFeatureReport
from needlecast_ml.quantum.feature_maps import MapName, make_feature_map
from needlecast_ml.quantum.kernels import fidelity, prepare_states
from needlecast_ml.quantum.qsvm import QuantumSVM, fit_qsvm

MAPS: tuple[MapName, ...] = ("angle", "zz", "iqp")
BATCH_SIZE = 256
TUNING_GENUINE_ROWS = 4096
TUNING_SEED = 2026


@dataclass(frozen=True)
class Candidate:
    scorer: Callable[[NDArray[np.float64]], NDArray[np.float64]]
    parameters: dict[str, object]
    tuning_ap: float
    quantum_model: QuantumSVM | None = None


def _publish_scores(
    candidate: Candidate,
    validation: NDArray[np.float64],
    validation_labels: NDArray[np.uint8],
    test: NDArray[np.float64],
    test_labels: NDArray[np.uint8],
    fpr_limit: float,
) -> dict[str, object]:
    validation_scores = candidate.scorer(validation)
    threshold = select_fpr_threshold(validation_labels, validation_scores, fpr_limit)
    test_scores = candidate.scorer(test)
    precision, recall, _ = precision_recall_curve(test_labels, test_scores, drop_intermediate=True)
    return {
        "parameters": candidate.parameters,
        "validation_threshold": threshold,
        "validation": frozen_threshold_metrics(validation_labels, validation_scores, threshold),
        "test": frozen_threshold_metrics(test_labels, test_scores, threshold),
        "test_roc_recall_at_fpr_cap": binary_metrics(
            test_labels,
            test_scores,
            threshold=0.5 if threshold is None else threshold,
            fpr_limit=fpr_limit,
        )["recall_at_fixed_fpr"],
        "test_pr_curve": {"precision": precision.tolist(), "recall": recall.tolist()},
    }


def run_ulb_qsvm(
    csv_path: Path,
    manifest_path: Path,
    features_path: Path,
    output_dir: Path,
    *,
    fpr_limit: float,
    cache_dir: Path | None,
) -> dict[str, object]:
    if not 0 <= fpr_limit < 1:
        raise ValueError("The validation false-positive rate cap must be in [0, 1).")
    dataset, split, split_sha = load_frozen_ulb(csv_path, manifest_path)
    features_bytes = features_path.read_bytes()
    features = FittedFeatureReport.model_validate_json(features_bytes)
    if features.dataset_sha256 != dataset.sha256 or features.split_manifest_sha256 != split_sha:
        raise ValueError("The M03 report must match the exact ULB data and chronological split.")

    validation_rows = split.validation
    y_validation = dataset.labels[validation_rows]
    y_test = dataset.labels[split.test]
    fraud_positions = np.flatnonzero(y_validation == 1)
    genuine_positions = np.flatnonzero(y_validation == 0)
    selection = np.random.default_rng(TUNING_SEED).choice(
        genuine_positions, min(TUNING_GENUINE_ROWS, len(genuine_positions)), replace=False
    )
    tuning = np.sort(np.concatenate((fraud_positions, selection)))
    y_tuning = y_validation[tuning]
    train_pool = set(split.train.tolist())
    folds: list[dict[str, object]] = []
    for fold in features.folds:
        assert_fit_on_train(fold.train_row_ids, train_pool)
        chosen = next(
            entry
            for entry in fold.candidates
            if entry.transform.reducer.method == features.selected.method
            and entry.transform.width == features.selected.width
        )
        transform, schema_id = chosen.transform, chosen.schema_id
        rows = np.asarray(fold.train_row_ids, dtype=np.int64)
        train = transform.transform(dataset.features[rows], FEATURE_NAMES)
        target = dataset.labels[rows]
        validation = transform.transform(dataset.features[validation_rows], FEATURE_NAMES)
        test = transform.transform(dataset.features[split.test], FEATURE_NAMES)
        tuning_inputs = validation[tuning]

        quantum_trials: list[Candidate] = []
        for map_name in MAPS:
            for bandwidth in (0.5, 1.0):
                feature_map = make_feature_map(map_name, transform.width, bandwidth)
                states, fingerprint = prepare_states(
                    feature_map,
                    train,
                    schema_id=schema_id,
                    row_ids=rows,
                    cache_dir=cache_dir,
                    batch_size=BATCH_SIZE,
                )
                kernel = fidelity(states, states)
                for c in (1.0, 10.0):
                    model = fit_qsvm(
                        kernel, states, rows, feature_map, schema_id, labels=target, c=c
                    )
                    score = partial(model.score, schema_id=schema_id, batch_size=BATCH_SIZE)
                    quantum_trials.append(
                        Candidate(
                            score,
                            {
                                "map": map_name,
                                "bandwidth": bandwidth,
                                "C": c,
                                "map_fingerprint": feature_map.fingerprint,
                                "state_fingerprint": fingerprint,
                            },
                            float(average_precision_score(y_tuning, score(tuning_inputs))),
                            model,
                        )
                    )

        rbf_trials: list[Candidate] = []
        rff_trials: list[Candidate] = []
        for gamma in (1 / transform.width, 4 / transform.width):
            for c in (1.0, 10.0):
                svm = SVC(kernel="rbf", gamma=gamma, C=c, class_weight="balanced").fit(
                    train, target
                )

                def rbf_score(inputs: NDArray[np.float64], estimator=svm) -> NDArray[np.float64]:
                    return expit(estimator.decision_function(inputs))

                rbf_trials.append(
                    Candidate(
                        rbf_score,
                        {"gamma": gamma, "C": c},
                        float(average_precision_score(y_tuning, rbf_score(tuning_inputs))),
                    )
                )
                rff = make_pipeline(
                    RBFSampler(gamma=gamma, n_components=256, random_state=fold.seed),
                    LogisticRegression(C=c, class_weight="balanced", max_iter=1000),
                ).fit(train, target)

                def rff_score(inputs: NDArray[np.float64], estimator=rff) -> NDArray[np.float64]:
                    return estimator.predict_proba(inputs)[:, 1]

                rff_trials.append(
                    Candidate(
                        rff_score,
                        {"gamma": gamma, "C": c, "features": 256},
                        float(average_precision_score(y_tuning, rff_score(tuning_inputs))),
                    )
                )

        trials = {
            "qsvm": quantum_trials,
            "rbf_svm": rbf_trials,
            "random_fourier_features": rff_trials,
        }
        winners = {
            name: max(candidates, key=lambda trial: trial.tuning_ap)
            for name, candidates in trials.items()
        }
        quantum_model = winners["qsvm"].quantum_model
        assert quantum_model is not None
        genuine = target == 0
        states, fingerprint = prepare_states(
            quantum_model.feature_map,
            train[genuine],
            schema_id=schema_id,
            row_ids=rows[genuine],
            cache_dir=cache_dir,
            batch_size=BATCH_SIZE,
        )
        novelty = fit_qsvm(
            fidelity(states, states), states, rows[genuine], quantum_model.feature_map, schema_id
        )
        novelty_score = partial(novelty.score, schema_id=schema_id, batch_size=BATCH_SIZE)
        winners["one_class_qsvm"] = Candidate(
            novelty_score,
            {
                "map": novelty.feature_map.name,
                "bandwidth": novelty.feature_map.bandwidth,
                "nu": 0.05,
                "map_fingerprint": novelty.feature_map.fingerprint,
                "state_fingerprint": fingerprint,
            },
            float(average_precision_score(y_tuning, novelty_score(tuning_inputs))),
            novelty,
        )

        results = {}
        for name, winner in winners.items():
            result = _publish_scores(winner, validation, y_validation, test, y_test, fpr_limit)
            if winner.quantum_model is not None:
                asset = output_dir / f"{name}-seed-{fold.seed}.npz"
                winner.quantum_model.save(asset)
                restored = QuantumSVM.load(asset)
                np.testing.assert_array_equal(
                    restored.support_row_ids, winner.quantum_model.support_row_ids
                )
                np.testing.assert_array_equal(
                    restored.score(validation[:32], schema_id=schema_id),
                    winner.scorer(validation[:32]),
                )
                result["asset"] = {
                    "path": asset.name,
                    "sha256": hashlib.sha256(asset.read_bytes()).hexdigest(),
                    "support_rows": len(restored.support_row_ids),
                }
            results[name] = result
        folds.append(
            {
                "seed": fold.seed,
                "schema_id": schema_id,
                "train_row_ids": rows.tolist(),
                "tuning_trials": {
                    name: [
                        {"parameters": trial.parameters, "tuning_ap": trial.tuning_ap}
                        for trial in candidates
                    ]
                    for name, candidates in trials.items()
                },
                "models": results,
            }
        )
    return {
        "schema_version": 1,
        "experiment": "ulb-matched-quantum-kernels",
        "dataset_sha256": dataset.sha256,
        "split_manifest_sha256": split_sha,
        "features_sha256": hashlib.sha256(features_bytes).hexdigest(),
        "reducer": features.selected.method,
        "width": features.selected.width,
        "validation_fpr_limit": fpr_limit,
        "tuning_validation_row_ids": validation_rows[tuning].tolist(),
        "test_transactions": len(y_test),
        "test_fraud": int(y_test.sum()),
        "batch_size": BATCH_SIZE,
        "software": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scikit_learn": sklearn.__version__,
            "platform": platform.platform(),
        },
        "folds": folds,
    }
