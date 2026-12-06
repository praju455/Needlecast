"""Run the four M06 conditions using the frozen ULB and M03 artifacts."""

import hashlib
import platform
from pathlib import Path

import numpy as np
import pennylane as qml
import sklearn
import torch
from numpy.typing import NDArray
from sklearn.metrics import precision_recall_curve
from torch import Tensor

from needlecast_ml.data.leakage import assert_fit_on_train
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.metrics import (
    binary_metrics,
    frozen_threshold_metrics,
    select_fpr_threshold,
)
from needlecast_ml.features.experiment import FEATURE_NAMES, FittedFeatureReport
from needlecast_ml.quantum.hqnn import (
    BATCH_SIZE,
    EVAL_BATCH_SIZE,
    FOCAL_GAMMA,
    LAYERS,
    LEARNING_RATE,
    MAX_EPOCHS,
    PATIENCE,
    SIMULATOR,
    WIRES,
    MatchedNeuralNetwork,
    fit_hqnn,
)
from needlecast_ml.quantum.hqnn_report import Architecture, HQNNReport, LossName, NeuralRun

ARCHITECTURES: tuple[Architecture, ...] = ("mlp", "hqnn")
LOSSES: tuple[LossName, ...] = ("weighted_bce", "weighted_focal")


def _model_inputs(angles: NDArray[np.float64]) -> Tensor:
    return torch.from_numpy((angles * (2 / np.pi) - 1).astype(np.float32))


def _save_verified_weights(model: MatchedNeuralNetwork, sample: Tensor, path: Path) -> str:
    with path.open("wb") as handle:
        np.savez_compressed(
            handle,
            **{name: param.detach().cpu().numpy() for name, param in model.state_dict().items()},
        )
    restored = MatchedNeuralNetwork(sample.shape[1], model.architecture)
    with np.load(path, allow_pickle=False) as weights:
        restored.load_state_dict({name: torch.from_numpy(weights[name]) for name in weights.files})
    if not np.array_equal(model.scores(sample), restored.scores(sample)):
        raise ValueError(f"Saved weights did not reproduce the validation scores: {path.name}")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run_ulb_hqnn(
    csv_path: Path, manifest_path: Path, features_path: Path, output_dir: Path, *, fpr_limit: float
) -> HQNNReport:
    if not 0 <= fpr_limit < 1:
        raise ValueError("The validation false-positive rate cap must be in [0, 1).")
    dataset, split, split_sha = load_frozen_ulb(csv_path, manifest_path)
    features_bytes = features_path.read_bytes()
    features = FittedFeatureReport.model_validate_json(features_bytes)
    if features.dataset_sha256 != dataset.sha256 or features.split_manifest_sha256 != split_sha:
        raise ValueError("The M03 report must match the exact ULB data and chronological split.")

    torch.set_num_threads(2)
    torch.use_deterministic_algorithms(True)
    y_validation = dataset.labels[split.validation]
    y_test = dataset.labels[split.test]
    train_pool = set(split.train.tolist())
    weights: dict[str, float] = {}
    runs: list[NeuralRun] = []
    for fold in features.folds:
        assert_fit_on_train(fold.train_row_ids, train_pool)
        chosen = next(
            entry
            for entry in fold.candidates
            if entry.transform.reducer.method == features.selected.method
            and entry.transform.width == features.selected.width
        )
        transform = chosen.transform
        rows = np.asarray(fold.train_row_ids, dtype=np.int64)
        train = _model_inputs(transform.transform(dataset.features[rows], FEATURE_NAMES))
        validation = _model_inputs(
            transform.transform(dataset.features[split.validation], FEATURE_NAMES)
        )
        test = _model_inputs(transform.transform(dataset.features[split.test], FEATURE_NAMES))
        labels = dataset.labels[rows]
        fraud_count = int(np.count_nonzero(labels))
        if not 0 < fraud_count < len(rows):
            raise ValueError(f"Seed {fold.seed} must contain both classes in its fit rows.")
        weights[str(fold.seed)] = (len(rows) - fraud_count) / fraud_count
        target = torch.from_numpy(labels.astype(np.float32))

        for architecture in ARCHITECTURES:
            for loss in LOSSES:
                fitted = fit_hqnn(
                    train,
                    target,
                    validation,
                    y_validation,
                    architecture=architecture,
                    loss=loss,
                    seed=fold.seed,
                )
                validation_scores = fitted.model.scores(validation)
                threshold = select_fpr_threshold(y_validation, validation_scores, fpr_limit)
                test_scores = fitted.model.scores(test)
                precision, recall, _ = precision_recall_curve(
                    y_test, test_scores, drop_intermediate=True
                )
                weights_file = f"{architecture}-{loss}-seed-{fold.seed}.npz"
                runs.append(
                    NeuralRun(
                        seed=fold.seed,
                        transform_schema_id=chosen.schema_id,
                        train_row_ids=fold.train_row_ids,
                        architecture=architecture,
                        loss=loss,
                        best_epoch=fitted.best_epoch,
                        epoch_history=fitted.history,
                        gradients=fitted.gradients,
                        training_seconds=fitted.training_seconds,
                        validation_threshold=threshold,
                        validation=frozen_threshold_metrics(
                            y_validation, validation_scores, threshold
                        ),
                        test=frozen_threshold_metrics(y_test, test_scores, threshold),
                        test_roc_recall_at_fpr_cap=binary_metrics(
                            y_test,
                            test_scores,
                            threshold=threshold or 0.5,
                            fpr_limit=fpr_limit,
                        )["recall_at_fixed_fpr"],
                        test_pr_curve={"precision": precision.tolist(), "recall": recall.tolist()},
                        weights_file=weights_file,
                        weights_sha256=_save_verified_weights(
                            fitted.model, validation[:32], output_dir / weights_file
                        ),
                    )
                )

    return HQNNReport(
        dataset_sha256=dataset.sha256,
        split_manifest_sha256=split_sha,
        features_sha256=hashlib.sha256(features_bytes).hexdigest(),
        validation_fpr_limit=fpr_limit,
        test_transactions=len(y_test),
        test_fraud=int(np.count_nonzero(y_test)),
        protocol={
            "trainable_parameters_per_model": (features.selected.width + 2) * WIRES + WIRES**2 + 1,
            "reducer": features.selected.method,
            "input_width": features.selected.width,
            "input_scaling": "linearly convert frozen [0, pi] angles to [-1, 1]",
            "qubits": WIRES,
            "quantum_layers": LAYERS,
            "simulator": SIMULATOR,
            "differentiation": "backpropagation",
            "shots": None,
            "device": "cpu",
            "embedding": "RY(pi * tanh encoder output)",
            "variational_layer": "RX then RY on each qubit, followed by a directed CNOT ring",
            "readout": "one Z expectation per qubit",
            "quantum_initialization": "uniform [-0.1, 0.1]",
            "classical_initialization": "PyTorch Linear defaults; shared encoder and head by seed",
            "classical_hidden": "bias-free Linear followed by tanh",
            "optimizer": "Adam",
            "learning_rate": LEARNING_RATE,
            "batch_size": BATCH_SIZE,
            "evaluation_batch_size": EVAL_BATCH_SIZE,
            "max_epochs": MAX_EPOCHS,
            "patience": PATIENCE,
            "selection": "first epoch with highest full-validation AP",
            "positive_weights_by_seed": weights,
            "focal_gamma": FOCAL_GAMMA,
            "threshold_selection": "maximum validation recall within the FPR cap",
            "torch_threads": torch.get_num_threads(),
            "deterministic_algorithms": True,
        },
        software={
            "python": platform.python_version(),
            "platform": platform.platform(),
            "machine": platform.machine(),
            "numpy": np.__version__,
            "scikit_learn": sklearn.__version__,
            "pennylane": qml.__version__,
            "torch": torch.__version__,
        },
        runs=runs,
    )
