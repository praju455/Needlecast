"""Evaluate ULB drift, paired noise, and outages on the frozen M07 policies."""

import hashlib
import platform
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from scipy.special import expit
from xgboost import XGBClassifier

from needlecast_ml.cascade.policy import Policy
from needlecast_ml.cascade.report import CascadeBundle, CascadeReport, SeedResult
from needlecast_ml.data.benchmark_sources import row_hash
from needlecast_ml.data.manifest import load_frozen_ulb
from needlecast_ml.features.experiment import FEATURE_NAMES
from needlecast_ml.quantum.kernels import fidelity
from needlecast_ml.quantum.qsvm import QuantumSVM
from needlecast_ml.robustness.noise import sample_overlaps
from needlecast_ml.robustness.shift import (
    PSI_ALERT,
    FloatArray,
    Labels,
    operating_point,
    population_stability,
    quantile_edges,
    time_windows,
)

NOISE_SEED = 42
SHOT_SEEDS = (7001, 7002, 7003)
OUTAGE_SEED = 8801


def digest(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


@dataclass(frozen=True)
class Snapshot:
    config: CascadeBundle
    screen: XGBClassifier
    quantum: QuantumSVM
    baseline: Policy
    selected: Policy

    def stages(self, inputs: FloatArray) -> tuple[FloatArray, FloatArray, FloatArray]:
        raw = self.screen.predict_proba(inputs)[:, 1].astype(np.float64)
        classical = self.config.calibration.scores(raw[:, None])
        eligible = self.selected.eligible(classical)
        combined = np.full(len(inputs), np.nan)
        if eligible.any():
            angles = self.config.transform.transform(inputs[eligible], FEATURE_NAMES)
            quantum = self.quantum.score(angles, schema_id=self.config.transform.schema_id)
            combined[eligible] = self.config.combiner.scores(
                np.column_stack((raw[eligible], quantum))
            )
        return raw, classical, combined


def load_snapshot(path: Path, report: CascadeReport, run: SeedResult) -> Snapshot:
    seed = run.seed
    folder = path.parent / f"seed-{seed}"
    content = (folder / "policy.json").read_bytes()
    if digest(content) != run.bundle_sha256:
        raise ValueError(f"Frozen policy checksum mismatch for seed {seed}.")
    config = CascadeBundle.model_validate_json(content)
    if (
        config.seed != seed
        or config.dataset_sha256 != report.dataset_sha256
        or config.split_manifest_sha256 != report.split_manifest_sha256
        or config.features_sha256 != report.features_sha256
        or tuple(config.transform.input_features) != FEATURE_NAMES
    ):
        raise ValueError(f"Frozen policy metadata mismatch for seed {seed}.")
    xgb, qsvm = folder / "xgboost.json", folder / "qsvm.npz"
    if (
        digest(xgb.read_bytes()) != config.xgboost_sha256
        or digest(qsvm.read_bytes()) != config.qsvm_sha256
    ):
        raise ValueError(f"Frozen model checksum mismatch for seed {seed}.")
    screen = XGBClassifier(n_jobs=2)
    screen.load_model(xgb)
    quantum = QuantumSVM.load(qsvm)
    baseline = next(item.validation for item in run.options if item.validation.routing_budget == 0)
    selected = next(
        item.validation
        for item in run.options
        if item.validation.routing_budget == run.selected_budget
    )
    if (
        quantum.schema_id != config.transform.schema_id
        or quantum.feature_map.width != config.transform.width
        or screen.n_features_in_ != len(FEATURE_NAMES)
        or selected != config.operating_policy
        or baseline not in config.validation_candidates
        or selected.policy.classical_threshold != baseline.policy.classical_threshold
    ):
        raise ValueError(f"Frozen model or policy mismatch for seed {seed}.")
    return Snapshot(config, screen, quantum, baseline.policy, selected.policy)


def _paired_noise(
    snapshot: Snapshot,
    tx: FloatArray,
    labels: Labels,
    rows: NDArray[np.intp],
    raw: FloatArray,
    classical: FloatArray,
    ideal: FloatArray,
    edges: FloatArray,
) -> dict[str, object]:
    policy, qsvm = snapshot.selected, snapshot.quantum
    eligible = policy.eligible(classical)
    if not eligible.any():
        raise ValueError("The paired shot experiment needs at least one routed transaction.")
    angles = snapshot.config.transform.transform(tx[eligible], FEATURE_NAMES)
    exact = fidelity(qsvm.feature_map.states(angles), qsvm.support_states)
    q_ideal = expit(exact @ qsvm.coefficients + qsvm.intercept)
    np.testing.assert_allclose(
        q_ideal, qsvm.score(angles, schema_id=qsvm.schema_id), atol=1e-11, rtol=0
    )
    _, oracle = policy.apply(classical, ideal)
    amounts = tx[:, -1]
    cases: list[dict[str, object]] = []
    for strength in (0.0, 0.01, 0.05, 0.15):
        for shots in (None, 128, 512, 2048):
            seeds = (None,) if shots is None else SHOT_SEEDS
            for seed in seeds:
                observed = sample_overlaps(
                    exact,
                    width=qsvm.feature_map.width,
                    depolarization=strength,
                    shots=shots,
                    rng=np.random.default_rng(0 if seed is None else seed),
                )
                q_scores = expit(observed @ qsvm.coefficients + qsvm.intercept)
                combined = ideal.copy()
                combined[eligible] = snapshot.config.combiner.scores(
                    np.column_stack((raw[eligible], q_scores))
                )
                _, flags = policy.apply(classical, combined)
                cases.append(
                    {
                        "depolarization": strength,
                        "shots": shots,
                        "rng_seed": seed,
                        "kernel_rmse": float(np.sqrt(np.mean((observed - exact) ** 2))),
                        "mean_absolute_qsvm_score_change": float(
                            np.mean(np.abs(q_scores - q_ideal))
                        ),
                        "review_flips": int(np.count_nonzero(flags != oracle)),
                        "operating_point": operating_point(
                            labels, amounts, classical, combined, policy, edges
                        ),
                    }
                )
    return {
        "classification_population": len(tx),
        "selected_seed": NOISE_SEED,
        "quantum_width": qsvm.feature_map.width,
        "feature_map": qsvm.feature_map.name,
        "bandwidth": qsvm.feature_map.bandwidth,
        "support_rows": len(qsvm.support_states),
        "support_sha256": row_hash(qsvm.support_row_ids),
        "paired_rows": int(eligible.sum()),
        "paired_fraud": int(labels[eligible].sum()),
        "routed_row_sha256": row_hash(rows[eligible]),
        "routed_row_ids": rows[eligible].tolist(),
        "simulator": "NumPy exact overlap with analytic global depolarizing output and binomial shots",
        "scenarios": cases,
    }


def run_robustness(csv: Path, manifest: Path, cascade: Path) -> dict[str, object]:
    dataset, split, manifest_hash = load_frozen_ulb(csv, manifest)
    content = cascade.read_bytes()
    report = CascadeReport.model_validate_json(content)
    if report.dataset_sha256 != dataset.sha256 or report.split_manifest_sha256 != manifest_hash:
        raise ValueError("The cascade must use the same ULB dataset and frozen split.")
    rows = split.test
    tx, labels, times = dataset.features[rows], dataset.labels[rows], dataset.timestamps[rows]
    windows = time_windows(times)
    reference = dataset.features[split.validation]
    feature = FEATURE_NAMES.index("V14")
    shifted = tx.copy()
    shift = 2 * float(np.std(reference[:, feature]))
    shifted[:, feature] += shift
    reference_times = dataset.timestamps[split.validation]
    definitions = [
        {
            "window": f"test-{i}",
            "rows": len(times[window]),
            "fraud": int(labels[window].sum()),
            "start_seconds": float(times[window][0]),
            "end_seconds": float(times[window][-1]),
            "row_sha256": row_hash(rows[window]),
        }
        for i, window in enumerate(windows, 1)
    ]
    all_periods = [
        ("validation", reference),
        *[(f"test-{i}", tx[window]) for i, window in enumerate(windows, 1)],
        ("injected_v14", shifted),
    ]
    drift = {
        name: {
            key: population_stability(reference[:, i], population[:, i])
            for i, key in enumerate(FEATURE_NAMES)
        }
        for name, population in all_periods
    }
    if drift["injected_v14"]["V14"] < PSI_ALERT:
        raise ValueError("The drift injection did not trigger the monitored V14 signal.")
    runs = []
    noise = None
    for run in report.runs:
        snapshot = load_snapshot(cascade, report, run)
        _, classical_ref, combined_ref = snapshot.stages(reference)
        policies = {"xgboost": snapshot.baseline, "selected": snapshot.selected}
        edges = {
            name: quantile_edges(policy.apply(classical_ref, combined_ref)[0])
            for name, policy in policies.items()
        }
        raw, classical, combined = snapshot.stages(tx)
        validation_metrics = {
            name: operating_point(
                dataset.labels[split.validation],
                reference[:, -1],
                classical_ref,
                combined_ref,
                policy,
                edges[name],
            )
            for name, policy in policies.items()
        }
        period_metrics = []
        for metadata, window in zip(definitions, windows, strict=True):
            arms = {
                name: operating_point(
                    labels[window],
                    tx[window, -1],
                    classical[window],
                    combined[window],
                    policy,
                    edges[name],
                )
                for name, policy in policies.items()
            }
            period_metrics.append(
                {
                    "window": metadata["window"],
                    "arms": arms,
                    "classical_score_psi": population_stability(classical_ref, classical[window]),
                }
            )
        _, shifted_classical, shifted_combined = snapshot.stages(shifted)
        changed = np.flatnonzero(snapshot.selected.eligible(classical))
        failed = np.random.default_rng(OUTAGE_SEED).choice(
            changed, int(len(changed) * 0.20), replace=False
        )
        partial = combined.copy()
        partial[failed] = np.nan
        full = np.full(len(combined), np.nan)
        if not all(
            np.array_equal(a, b)
            for a, b in zip(
                snapshot.baseline.apply(classical, full),
                snapshot.selected.apply(classical, full),
                strict=True,
            )
        ):
            raise ValueError("A total outage changed the classical baseline.")
        runs.append(
            {
                "seed": run.seed,
                "bundle_sha256": run.bundle_sha256,
                "windows": period_metrics,
                "validation": validation_metrics,
                "test": {
                    name: operating_point(
                        labels, tx[:, -1], classical, combined, policy, edges[name]
                    )
                    for name, policy in policies.items()
                },
                "injected_v14": {
                    "score_psi": population_stability(classical_ref, shifted_classical),
                    "arms": {
                        name: operating_point(
                            labels,
                            tx[:, -1],
                            shifted_classical,
                            shifted_combined,
                            policy,
                            edges[name],
                        )
                        for name, policy in policies.items()
                    },
                },
                "partial_outage": operating_point(
                    labels, tx[:, -1], classical, partial, snapshot.selected, edges["selected"]
                ),
                "full_outage": operating_point(
                    labels, tx[:, -1], classical, full, snapshot.selected, edges["selected"]
                ),
                "full_outage_matches_classical": True,
            }
        )
        if run.seed == NOISE_SEED:
            noise = _paired_noise(
                snapshot, tx, labels, rows, raw, classical, combined, edges["selected"]
            )
    if noise is None:
        raise ValueError("The frozen report does not contain the designated shot experiment seed.")
    return {
        "schema_version": 1,
        "experiment": "ulb-frozen-policy-stress",
        "dataset_sha256": dataset.sha256,
        "split_manifest_sha256": manifest_hash,
        "cascade_sha256": digest(content),
        "validation_reference": {
            "rows": len(reference),
            "start_seconds": float(reference_times[0]),
            "end_seconds": float(reference_times[-1]),
            "row_sha256": row_hash(split.validation),
        },
        "test_row_sha256": row_hash(rows),
        "test_windows": definitions,
        "psi_alert_threshold": PSI_ALERT,
        "feature_psi": drift,
        "injection": {
            "feature": "V14",
            "added_value": shift,
            "reference_std_multiple": 2.0,
            "partial_outage_rng_seed": OUTAGE_SEED,
            "partial_outage_target_share": 0.20,
        },
        "software": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "machine": platform.machine(),
        },
        "runs": runs,
        "noise": noise,
    }
