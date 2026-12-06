"""Fit an unsupervised Isolation Forest with fraud-oriented anomaly scores."""

from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray
from sklearn.ensemble import IsolationForest


def anomaly_scores(
    seed: int, max_samples: int
) -> tuple[
    Callable[[NDArray[np.float64], NDArray[np.uint8]], object],
    Callable[[NDArray[np.float64]], NDArray[np.float64]],
]:
    estimator = IsolationForest(
        n_estimators=100, max_samples=max_samples, random_state=seed, n_jobs=1
    )

    def scores(features: NDArray[np.float64]) -> NDArray[np.float64]:
        return -estimator.score_samples(features)

    return estimator.fit, scores
