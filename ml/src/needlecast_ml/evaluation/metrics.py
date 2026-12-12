"""Compute the M02 binary model comparison metrics with an explicit operating point."""

import numpy as np
from numpy.typing import ArrayLike, NDArray
from sklearn.metrics import average_precision_score, f1_score, matthews_corrcoef, roc_curve


def _binary_scores(
    labels: ArrayLike, scores: ArrayLike
) -> tuple[NDArray[np.uint8], NDArray[np.float64]]:
    y, p = np.asarray(labels), np.asarray(scores, dtype=float)
    if y.ndim != 1 or y.shape != p.shape or set(y.tolist()) != {0, 1}:
        raise ValueError("Provide aligned vectors with both binary classes.")
    if not np.all((0 <= p) & (p <= 1)):
        raise ValueError("Scores must be in [0, 1].")
    return y.astype(np.uint8), p


def binary_metrics(
    labels: ArrayLike, scores: ArrayLike, *, threshold: float, fpr_limit: float
) -> dict[str, float]:
    """Return average precision, maximum ROC recall within the FPR limit, F1, and MCC."""
    y, p = _binary_scores(labels, scores)
    if not 0 <= threshold <= 1 or not 0 <= fpr_limit <= 1:
        raise ValueError("Scores, threshold and FPR limit must be in [0, 1].")
    false_rate, recall, _ = roc_curve(y, p, drop_intermediate=False)
    prediction = p >= threshold
    return {
        "pr_auc": float(average_precision_score(y, p)),
        "recall_at_fixed_fpr": float(recall[false_rate <= fpr_limit].max()),
        "f1": float(f1_score(y, prediction, zero_division=0)),
        "mcc": float(matthews_corrcoef(y, prediction)),
    }


def select_fpr_threshold(labels: ArrayLike, scores: ArrayLike, limit: float) -> float | None:
    """Maximize validation recall under the FPR cap, breaking ties toward fewer alerts."""
    y, p = _binary_scores(labels, scores)
    if not 0 <= limit <= 1:
        raise ValueError("FPR limit must be in [0, 1].")
    false_rate, recall, thresholds = roc_curve(y, p, drop_intermediate=False)
    eligible = np.flatnonzero(false_rate <= limit)
    threshold = float(thresholds[eligible[np.argmax(recall[eligible])]])
    return None if np.isposinf(threshold) else threshold


def frozen_threshold_metrics(
    labels: ArrayLike, scores: ArrayLike, threshold: float | None
) -> dict[str, float | int]:
    """Evaluate a threshold chosen on validation. A missing threshold means no alerts."""
    p = np.asarray(scores, dtype=float)
    if threshold is not None and not 0 <= threshold <= 1:
        raise ValueError("Threshold must be in [0, 1].")
    alerts = np.zeros(p.shape, dtype=bool) if threshold is None else p >= threshold
    return decision_metrics(labels, p, alerts)


def top_review_mask(scores: ArrayLike, review_count: int) -> NDArray[np.bool_]:
    """Flag the highest scores at an exact workload, breaking ties by input order."""
    values = np.asarray(scores, dtype=float)
    if values.ndim != 1 or not np.isfinite(values).all() or not 0 <= review_count <= len(values):
        raise ValueError("Provide finite scores and a review count within the evaluation window.")
    order = np.argsort(-values, kind="stable")
    flags = np.zeros(len(values), dtype=bool)
    flags[order[:review_count]] = True
    return flags


def decision_metrics(
    labels: ArrayLike, scores: ArrayLike, decisions: ArrayLike
) -> dict[str, float | int]:
    """Evaluate ranking and decisions made by one or several frozen thresholds."""
    y, p = _binary_scores(labels, scores)
    alerts = np.asarray(decisions)
    if alerts.shape != y.shape or alerts.dtype.kind != "b":
        raise ValueError("Decisions must be aligned boolean flags.")
    fraud = y == 1
    tp = int(np.count_nonzero(alerts & fraud))
    fp = int(np.count_nonzero(alerts & ~fraud))
    fn = int(np.count_nonzero(~alerts & fraud))
    tn = int(np.count_nonzero(~alerts & ~fraud))
    return {
        "average_precision": float(average_precision_score(y, p)),
        "recall": tp / (tp + fn),
        "false_positive_rate": fp / (fp + tn),
        "f1": float(f1_score(y, alerts, zero_division=0)),
        "mcc": float(matthews_corrcoef(y, alerts)),
        "alerts": tp + fp,
        "true_positives": tp,
        "false_positives": fp,
        "false_negatives": fn,
        "true_negatives": tn,
    }
