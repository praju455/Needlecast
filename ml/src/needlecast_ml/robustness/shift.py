"""Use fixed validation bins and contiguous held-out windows to measure shift."""

import numpy as np
from numpy.typing import NDArray

from needlecast_ml.cascade.cost_model import expected_cost
from needlecast_ml.cascade.policy import Policy
from needlecast_ml.classical.baselines import COST_SCENARIOS
from needlecast_ml.evaluation.metrics import decision_metrics

FloatArray = NDArray[np.float64]
Labels = NDArray[np.uint8]
PSI_ALERT = 0.20


def time_windows(timestamps: FloatArray) -> list[slice]:
    """Place ties at the boundary in the later window."""
    if timestamps.ndim != 1 or len(timestamps) < 3 or np.any(np.diff(timestamps) < 0):
        raise ValueError("Provide at least three chronological observations.")
    indices = np.searchsorted(
        timestamps, timestamps[[len(timestamps) // 3, 2 * len(timestamps) // 3]]
    )
    first, second = int(indices[0]), int(indices[1])
    if not 0 < first < second < len(timestamps):
        raise ValueError("The timestamps cannot form three nonempty chronological windows.")
    return [slice(0, first), slice(first, second), slice(second, len(timestamps))]


def quantile_edges(reference: FloatArray) -> FloatArray:
    interior = np.unique(np.quantile(reference, np.linspace(0.1, 0.9, 9)))
    return np.r_[-np.inf, interior, np.inf]


def population_stability(reference: FloatArray, current: FloatArray) -> float:
    """Compute PSI on reference deciles with a half-count per bin."""
    edges = quantile_edges(reference)
    p, q = (np.histogram(values, bins=edges)[0] + 0.5 for values in (reference, current))
    p, q = p / p.sum(), q / q.sum()
    return float(np.sum((q - p) * np.log(q / p)))


def calibration(labels: Labels, scores: FloatArray, edges: FloatArray) -> dict[str, object]:
    bucket = np.searchsorted(edges[1:-1], scores, side="right")
    rows = np.bincount(bucket, minlength=len(edges) - 1)
    fraud = np.bincount(bucket, weights=labels, minlength=len(rows))
    predicted = np.bincount(bucket, weights=scores, minlength=len(rows))
    used = rows > 0
    return {
        "brier": float(np.mean((scores - labels) ** 2)),
        "expected_calibration_error": float(np.abs(fraud - predicted).sum() / len(labels)),
        "mean_score": float(scores.mean()),
        "observed_fraud_rate": float(labels.mean()),
        "bins": [
            {"rows": int(n), "observed": float(observed), "predicted": float(mean)}
            for n, observed, mean in zip(
                rows[used], fraud[used] / rows[used], predicted[used] / rows[used], strict=True
            )
        ],
    }


def operating_point(
    labels: Labels,
    amounts: FloatArray,
    classical: FloatArray,
    combined: FloatArray,
    policy: Policy,
    edges: FloatArray,
) -> dict[str, object]:
    scores, flags = policy.apply(classical, combined)
    routed = policy.eligible(classical)
    unresolved = routed & ~np.isfinite(combined)
    metrics = decision_metrics(labels, scores, flags)
    return {
        "metrics": metrics,
        "review_share": float(flags.mean()),
        "routed": int(routed.sum()),
        "routed_share": float(routed.mean()),
        "fallbacks": int(unresolved.sum()),
        "expected_cost_inr": expected_cost(labels, flags, amounts, **COST_SCENARIOS["reference"]),
        "calibration": calibration(labels, scores, edges),
    }
