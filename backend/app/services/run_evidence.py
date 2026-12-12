"""Project validated local reports into public summaries without row-level data."""

import json
from collections.abc import Callable
from io import BytesIO
from statistics import mean
from typing import TypeVar
from zipfile import BadZipFile

import numpy as np
from needlecast_ml.evaluation.artifacts import Trend
from needlecast_ml.features.reduction import PcaState
from needlecast_ml.quantum.diagnostics import QuantumDiagnosticsReport
from needlecast_ml.quantum.hqnn_report import HQNNReport

from backend.app.schemas.api import PublishedRun
from backend.app.schemas.run_evidence import (
    BenchmarkPolicy,
    CircuitSummary,
    KernelSummary,
    NoiseSummary,
    RunEvidence,
    ShotSummary,
    SplitSummary,
)
from backend.app.services.model_bundles import FEATURE_SCHEMA_ID, PublishedBundle, digest

T = TypeVar("T")


def published_metadata(bundle: PublishedBundle) -> PublishedRun:
    config = bundle.config
    return PublishedRun(
        run_id=bundle.reference.id,
        policy_id=bundle.policy_id,
        feature_schema_id=FEATURE_SCHEMA_ID,
        feature_names=config.transform.input_features,
        dataset_sha256=config.dataset_sha256,
        split_manifest_sha256=config.split_manifest_sha256,
        seed=config.seed,
        quantum_routing_enabled=bundle.policy.band is not None,
    )


def _optional(load: Callable[[], T], default: T) -> T:
    try:
        return load()
    except (
        OSError,
        ValueError,
        KeyError,
        IndexError,
        TypeError,
        StopIteration,
        EOFError,
        BadZipFile,
    ):
        return default


def _splits(bundle: PublishedBundle, read: Callable[[str], bytes]) -> list[SplitSummary]:
    content = read("ulb-2013-kaggle-v3-splits.json")
    if digest(content) != bundle.config.split_manifest_sha256:
        return []
    manifest = json.loads(content)
    return [
        SplitSummary(
            window=key.title(),
            **{
                field: manifest["report"][key][field]
                for field in (
                    "transactions",
                    "fraud_transactions",
                    "start_seconds",
                    "end_seconds",
                )
            },
        )
        for key in ("train", "validation", "test")
    ]


def _quantum(
    bundle: PublishedBundle, read: Callable[[str], bytes]
) -> tuple[list[CircuitSummary], KernelSummary | None]:
    directory = "m05-ulb-diagnostics-v1"
    report = QuantumDiagnosticsReport.model_validate_json(read(f"{directory}/report.json"))
    if (
        report.dataset_sha256 != bundle.config.dataset_sha256
        or report.split_manifest_sha256 != bundle.config.split_manifest_sha256
        or report.features_sha256 != bundle.config.features_sha256
        or report.kernel_comparison_sha256 != bundle.report.kernels_sha256
    ):
        return [], None
    circuits = [
        CircuitSummary(
            name=name,
            width=c.width,
            depth=c.overlap.raw.depth,
            transpiled_depth=c.overlap.transpiled.depth,
            two_qubit_gates=c.overlap.transpiled.two_qubit_gate_count,
        )
        for name, c in report.circuits.items()
    ]
    name = bundle.quantum.feature_map.name
    sweep = [
        point
        for point in report.sweep
        if point.map == name
        and point.seed == report.heatmap_seed
        and point.bandwidth == report.heatmap_bandwidths[name]
    ]

    def kernel() -> KernelSummary:
        full_width = next(point for point in sweep if point.width == report.circuits[name].width)
        with np.load(
            BytesIO(read(f"{directory}/heatmap-matrices.npz")), allow_pickle=False
        ) as archive:
            matrix = archive[name]
            labels = np.array(report.labels)
            if (
                matrix.shape != (len(labels), len(labels))
                or not np.array_equal(archive["labels"], labels)
                or not np.array_equal(archive["row_ids"], report.validation_row_ids)
                or not np.isfinite(matrix).all()
                or not np.allclose(matrix, matrix.T, atol=1e-10)
            ):
                raise ValueError("Kernel matrix and report are inconsistent.")
            sample = np.r_[np.flatnonzero(labels == 0)[:8], np.flatnonzero(labels == 1)[:8]]
            grid = matrix[np.ix_(sample, sample)].tolist()
        return KernelSummary(
            name=name,
            matrix=grid,
            classes=labels[sample].tolist(),
            alignment=full_width.centered_label_alignment,
            concentration=[
                Trend(label=str(point.width), value=point.off_diagonal_variance)
                for point in sorted(sweep, key=lambda item: item.width)
            ],
        )

    return circuits, _optional(kernel, None)


def _gradients(bundle: PublishedBundle, read: Callable[[str], bytes]) -> list[Trend]:
    report = HQNNReport.model_validate_json(read("m06-ulb-hqnn-v1/report.json"))
    if (
        report.dataset_sha256 != bundle.config.dataset_sha256
        or report.split_manifest_sha256 != bundle.config.split_manifest_sha256
        or report.features_sha256 != bundle.config.features_sha256
    ):
        return []
    run = next(
        row
        for row in report.runs
        if row.seed == bundle.config.seed
        and row.architecture == "hqnn"
        and row.loss == "weighted_bce"
        and row.transform_schema_id == bundle.config.transform.schema_id
    )
    return [
        Trend(label=layer, value=summary.mean_parameter_variance)
        for layer, summary in run.gradients.items()
    ]


def _noise(bundle: PublishedBundle, read: Callable[[str], bytes]) -> NoiseSummary | None:
    report = json.loads(read("m10-ulb-robustness-v1.json"))
    if (
        report["schema_version"] != 1
        or report["experiment"] != "ulb-frozen-policy-stress"
        or report["dataset_sha256"] != bundle.config.dataset_sha256
        or report["split_manifest_sha256"] != bundle.config.split_manifest_sha256
        or report["cascade_sha256"] != bundle.reference.report_sha256
    ):
        return None
    noise = report["noise"]
    groups: dict[tuple[int, float], list[dict]] = {}
    ideal_recall = None
    for record in noise["scenarios"]:
        if record["shots"] is not None:
            groups.setdefault((record["shots"], record["depolarization"]), []).append(record)
        elif record["depolarization"] == 0:
            ideal_recall = record["operating_point"]["metrics"]["recall"]
    if ideal_recall is None or not groups:
        return None
    return NoiseSummary(
        seed=noise["selected_seed"],
        paired_rows=noise["paired_rows"],
        ideal_recall=ideal_recall,
        scenarios=[
            ShotSummary(
                shots=shots,
                depolarization=strength,
                kernel_rmse=mean(row["kernel_rmse"] for row in cases),
                recall=mean(row["operating_point"]["metrics"]["recall"] for row in cases),
                mean_review_flips=mean(row["review_flips"] for row in cases),
            )
            for (shots, strength), cases in sorted(groups.items(), key=lambda item: item[0][::-1])
        ],
    )


def summarize(bundle: PublishedBundle, read: Callable[[str], bytes]) -> RunEvidence:
    report = bundle.report
    run = next(row for row in report.runs if row.seed == bundle.config.seed)
    transform = bundle.config.transform
    selected = run.selected_budget if bundle.reference.policy == "selected" else 0
    unavailable: tuple[list[CircuitSummary], KernelSummary | None] = ([], None)
    circuits, kernel = _optional(lambda: _quantum(bundle, read), unavailable)
    return RunEvidence(
        run=published_metadata(bundle),
        test_transactions=report.test_transactions,
        test_fraud=report.test_fraud,
        validation_fpr_cap=report.validation_fpr_cap,
        splits=_optional(lambda: _splits(bundle, read), []),
        reducer=transform.reducer.method,
        qubits=transform.qubit_map,
        explained_variance=transform.reducer.explained_variance_ratio
        if isinstance(transform.reducer, PcaState)
        else [],
        benchmark=[
            BenchmarkPolicy(
                routing_budget=row.validation.routing_budget,
                selected=row.validation.routing_budget == selected,
                metrics=row.test,
                test_roc_recall_at_fpr_cap=row.test_roc_recall_at_fpr_cap,
                test_routed_share=row.test_routed_share,
                test_cost_inr=row.test_cost_inr["reference"].total,
                precision_recall=row.test_pr_curve,
            )
            for row in run.options
        ],
        circuits=circuits,
        kernel=kernel,
        hqnn_gradients=_optional(lambda: _gradients(bundle, read), []),
        noise=_optional(lambda: _noise(bundle, read), None),
    )
