"""Measure offline circuit and kernel behavior on a fixed ULB validation sample."""

import hashlib
import json
from collections import defaultdict
from pathlib import Path
from typing import Literal, Self

import numpy as np
from numpy.typing import ArrayLike, NDArray
from pydantic import model_validator
from sklearn.kernel_approximation import RBFSampler
from sklearn.metrics.pairwise import rbf_kernel

from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.evaluation.artifacts import Record
from needlecast_ml.evaluation.baseline_report import Checksum
from needlecast_ml.features.experiment import FEATURE_NAMES, FittedFeatureReport
from needlecast_ml.quantum.circuits import (
    BASIS_GATES,
    TRANSPILE_SEED,
    CircuitDiagnostics,
    export_circuit_pair,
)
from needlecast_ml.quantum.diagnostic_plots import plot_heatmaps, plot_sweep
from needlecast_ml.quantum.experiment import MAPS
from needlecast_ml.quantum.feature_maps import make_feature_map
from needlecast_ml.quantum.kernels import fidelity, validate_training_kernel

SAMPLE_SEED = 2026


class KernelSummary(Record):
    off_diagonal_mean: float
    off_diagonal_variance: float
    off_diagonal_p05: float
    off_diagonal_p95: float
    centered_label_alignment: float


class SweepPoint(KernelSummary):
    seed: int
    map: str
    width: int
    bandwidth: float
    feature_schema_id: Checksum


class QuantumDiagnosticsReport(Record):
    schema_version: Literal[1] = 1
    experiment: Literal["ulb-quantum-diagnostics"] = "ulb-quantum-diagnostics"
    dataset_sha256: Checksum
    split_manifest_sha256: Checksum
    features_sha256: Checksum
    kernel_comparison_sha256: Checksum
    sample_seed: int
    validation_row_ids: list[int]
    labels: list[Literal[0, 1]]
    row_order: str
    sweep: list[SweepPoint]
    matched_kernels: list[dict[str, object]]
    heatmap_seed: int
    heatmap_scale: tuple[float, float]
    heatmap_bandwidths: dict[str, float]
    heatmaps_svg: str
    heatmap_matrices: str
    sweep_svg: str
    circuit_row_ids: list[int]
    circuits: dict[str, CircuitDiagnostics]
    transpiler: dict[str, object]

    @model_validator(mode="after")
    def verify_sample_and_exports(self) -> Self:
        pairs = list(zip(self.labels, self.validation_row_ids, strict=True))
        if len(set(self.validation_row_ids)) != len(pairs) or pairs != sorted(pairs):
            raise ValueError("Diagnostic row IDs and class order must agree.")
        if set(self.labels) != {0, 1} or self.circuit_row_ids != [
            self.validation_row_ids[0],
            self.validation_row_ids[self.labels.index(1)],
        ]:
            raise ValueError(
                "Circuit references must match the first genuine and fraud sample rows."
            )
        if set(self.circuits) != set(MAPS) or len({point.seed for point in self.sweep}) < 1:
            raise ValueError("Each circuit family and at least one diagnostic fold are required.")
        for name, circuit in self.circuits.items():
            if (
                circuit.overlap.raw.svg != f"{name}-raw.svg"
                or circuit.overlap.transpiled.svg != f"{name}-transpiled.svg"
                or circuit.bandwidth != self.heatmap_bandwidths.get(name)
            ):
                raise ValueError("Circuit graphics must match their mapped family and bandwidth.")
        return self


def diagnose_kernel(matrix: ArrayLike, labels: ArrayLike) -> KernelSummary:
    """Summarize off-diagonals and cosine alignment of centered Gram matrices."""
    kernel = np.asarray(matrix, dtype=np.float64)
    classes = np.asarray(labels)
    if (
        classes.ndim != 1
        or len(classes) < 2
        or kernel.shape != (len(classes), len(classes))
        or set(classes.tolist()) != {0, 1}
        or not np.isfinite(kernel).all()
        or not np.allclose(kernel, kernel.T, rtol=0, atol=1e-10)
    ):
        raise ValueError("Kernel diagnostics need a symmetric matrix aligned to both classes.")
    rows, cols = np.triu_indices(len(classes), k=1)
    off_diagonal = kernel[rows, cols]
    means = kernel.mean(axis=0)
    centered = kernel - means[:, None] - means[None, :] + means.mean()
    centered_labels = classes.astype(np.float64) - classes.mean()
    ideal = np.outer(centered_labels, centered_labels)
    norm = np.linalg.norm(centered) * np.linalg.norm(ideal)
    alignment = 0.0 if norm == 0 else float(np.clip(np.sum(centered * ideal) / norm, -1, 1))
    low, high = np.quantile(off_diagonal, [0.05, 0.95])
    return KernelSummary(
        off_diagonal_mean=float(off_diagonal.mean()),
        off_diagonal_variance=float(off_diagonal.var()),
        off_diagonal_p05=float(low),
        off_diagonal_p95=float(high),
        centered_label_alignment=alignment,
    )


def run_ulb_diagnostics(
    csv_path: Path,
    manifest_path: Path,
    features_path: Path,
    kernel_report: Path,
    output_dir: Path,
) -> QuantumDiagnosticsReport:
    try:
        import matplotlib
        import qiskit
    except ModuleNotFoundError as error:
        raise ValueError(
            "Install ml/requirements/diagnostics.txt to export diagnostics."
        ) from error

    dataset, split, split_sha = load_frozen_ulb(csv_path, manifest_path)
    features_bytes, kernel_bytes = features_path.read_bytes(), kernel_report.read_bytes()
    features_sha = hashlib.sha256(features_bytes).hexdigest()
    features = FittedFeatureReport.model_validate_json(features_bytes)
    previous = json.loads(kernel_bytes)
    if (
        features.dataset_sha256 != dataset.sha256
        or features.split_manifest_sha256 != split_sha
        or previous.get("experiment") != "ulb-matched-quantum-kernels"
        or previous.get("features_sha256") != features_sha
        or previous.get("dataset_sha256") != dataset.sha256
        or previous.get("split_manifest_sha256") != split_sha
        or previous.get("width") != features.selected.width
    ):
        raise ValueError("M05 needs M03 transforms and M04 results for the exact ULB split.")

    by_seed = {fold["seed"]: fold for fold in previous["folds"]}
    if len(by_seed) != len(previous["folds"]) or set(by_seed) != {
        fold.seed for fold in features.folds
    }:
        raise ValueError("M04 fold seeds must match the M03 transform folds.")
    y_validation = dataset.labels[split.validation]
    fraud = split.validation[y_validation == 1]
    genuine = split.validation[y_validation == 0]
    count = min(len(fraud), len(genuine), 64)
    rng = np.random.default_rng(SAMPLE_SEED)
    rows = np.concatenate(
        (
            np.sort(rng.choice(genuine, count, replace=False)),
            np.sort(rng.choice(fraud, count, replace=False)),
        )
    )
    labels = dataset.labels[rows]
    inputs = dataset.features[rows]
    sweep: list[SweepPoint] = []
    comparisons = []
    heatmaps: dict[str, NDArray[np.float64]] = {}
    bandwidths: dict[str, float] = {}
    reference_seed = min(by_seed)
    circuits: dict[str, CircuitDiagnostics] = {}
    matplotlib.use("Agg")
    with matplotlib.rc_context({"svg.hashsalt": "needlecast-m05", "svg.fonttype": "none"}):
        for fold in features.folds:
            m04 = by_seed[fold.seed]
            selected = next(
                (item for item in fold.candidates if item.schema_id == m04["schema_id"]), None
            )
            if (
                selected is None
                or m04["train_row_ids"] != fold.train_row_ids
                or selected.transform.reducer.method != features.selected.method
                or selected.transform.width != features.selected.width
            ):
                raise ValueError(
                    "M04 must use the same training rows and selected transform as M03."
                )
            angles = selected.transform.transform(inputs, FEATURE_NAMES)

            for candidate in fold.candidates:
                transform = candidate.transform
                if transform.reducer.method != features.selected.method:
                    continue
                reduced = transform.transform(inputs, FEATURE_NAMES)
                for map_name in MAPS:
                    for bandwidth in (0.5, 1.0):
                        states = make_feature_map(map_name, transform.width, bandwidth).states(
                            reduced
                        )
                        matrix = fidelity(states, states)
                        validate_training_kernel(matrix)
                        sweep.append(
                            SweepPoint(
                                seed=fold.seed,
                                map=map_name,
                                width=transform.width,
                                bandwidth=bandwidth,
                                feature_schema_id=candidate.schema_id,
                                **diagnose_kernel(matrix, labels).model_dump(),
                            )
                        )

            results = m04["models"]
            config = results["qsvm"]["parameters"]
            states = make_feature_map(
                config["map"], selected.transform.width, config["bandwidth"]
            ).states(angles)
            qsvm = fidelity(states, states)
            rbf = rbf_kernel(angles, gamma=results["rbf_svm"]["parameters"]["gamma"])
            config = results["random_fourier_features"]["parameters"]
            sampler = RBFSampler(
                gamma=config["gamma"], n_components=config["features"], random_state=fold.seed
            )
            sampler.fit(
                selected.transform.transform(dataset.features[fold.train_row_ids], FEATURE_NAMES)
            )
            frequencies = sampler.transform(angles)
            rff = frequencies @ frequencies.T
            for name, matrix in (
                ("qsvm", qsvm),
                ("rbf_svm", rbf),
                ("random_fourier_features", rff),
            ):
                comparisons.append(
                    {
                        "seed": fold.seed,
                        "model": name,
                        "parameters": results[name]["parameters"],
                        "sample_kernel": diagnose_kernel(matrix, labels).model_dump(),
                        "m04_test": results[name]["test"],
                    }
                )
            if fold.seed == reference_seed:
                for map_name in MAPS:
                    trial = max(
                        (
                            item
                            for item in m04["tuning_trials"]["qsvm"]
                            if item["parameters"]["map"] == map_name
                        ),
                        key=lambda item: item["tuning_ap"],
                    )
                    bandwidth = trial["parameters"]["bandwidth"]
                    bandwidths[map_name] = bandwidth
                    feature_map = make_feature_map(map_name, selected.transform.width, bandwidth)
                    states = feature_map.states(angles)
                    heatmaps[map_name] = fidelity(states, states)
                    circuits[map_name] = export_circuit_pair(
                        feature_map, angles[[0, count]], output_dir
                    )
                heatmaps.update({"RBF": rbf, "RFF": rff})

        limit = max(
            1.0, np.ceil(max(np.abs(matrix).max() for matrix in heatmaps.values()) * 10) / 10
        )
        plot_heatmaps(output_dir / "kernel-heatmaps.svg", heatmaps, labels, float(limit))
        plot_sweep(output_dir / "kernel-sweep.svg", _mean_series(sweep))
        np.savez_compressed(
            output_dir / "heatmap-matrices.npz",
            angle=heatmaps["angle"],
            zz=heatmaps["zz"],
            iqp=heatmaps["iqp"],
            RBF=heatmaps["RBF"],
            RFF=heatmaps["RFF"],
            row_ids=rows,
            labels=labels,
        )

    return QuantumDiagnosticsReport(
        dataset_sha256=dataset.sha256,
        split_manifest_sha256=split_sha,
        features_sha256=features_sha,
        kernel_comparison_sha256=hashlib.sha256(kernel_bytes).hexdigest(),
        sample_seed=SAMPLE_SEED,
        validation_row_ids=rows.tolist(),
        labels=labels.tolist(),
        row_order="Class ascending (genuine, fraud), then source row ID ascending within class",
        sweep=sweep,
        matched_kernels=comparisons,
        heatmap_seed=reference_seed,
        heatmap_scale=(-float(limit), float(limit)),
        heatmap_bandwidths=bandwidths,
        heatmaps_svg="kernel-heatmaps.svg",
        heatmap_matrices="heatmap-matrices.npz",
        sweep_svg="kernel-sweep.svg",
        circuit_row_ids=rows[[0, count]].tolist(),
        circuits=circuits,
        transpiler={
            "qiskit_version": qiskit.__version__,
            "target": "synthetic bidirectional line",
            "basis_gates": list(BASIS_GATES),
            "optimization_level": 1,
            "seed": TRANSPILE_SEED,
            "initial_layout": list(range(features.selected.width)),
        },
    )


def _mean_series(
    sweep: list[SweepPoint],
) -> dict[tuple[str, float], list[tuple[int, float, float]]]:
    points: dict[tuple[str, float, int], list[SweepPoint]] = defaultdict(list)
    for point in sweep:
        points[point.map, point.bandwidth, point.width].append(point)
    series: dict[tuple[str, float], list[tuple[int, float, float]]] = defaultdict(list)
    for (name, bandwidth, width), folds in sorted(points.items()):
        variance = float(np.mean([point.off_diagonal_variance for point in folds]))
        alignment = float(np.mean([point.centered_label_alignment for point in folds]))
        series[name, bandwidth].append((width, variance, alignment))
    return dict(series)
