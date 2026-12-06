"""Fit portable sigmoid models from chronological out-of-fold scores."""

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import expit, logit
from sklearn.linear_model import LogisticRegression

from needlecast_ml.evaluation.artifacts import Record


def _log_odds(scores: ArrayLike) -> NDArray[np.float64]:
    values = np.asarray(scores, dtype=float)
    if values.ndim != 2 or not np.all((0 <= values) & (values <= 1)):
        raise ValueError("Provide a matrix of finite stage scores in [0, 1].")
    return logit(values.clip(1e-7, 1 - 1e-7))


class LogisticScore(Record):
    intercept: float
    coefficients: list[float]

    def scores(self, inputs: ArrayLike) -> NDArray[np.float64]:
        return expit(_log_odds(inputs) @ self.coefficients + self.intercept)


def fit_combiner(scores: ArrayLike, labels: ArrayLike) -> LogisticScore:
    """Fit an unweighted logistic model on original-prevalence out-of-fold scores."""
    final = LogisticRegression(C=1.0, max_iter=1000).fit(_log_odds(scores), labels)
    return LogisticScore(intercept=float(final.intercept_[0]), coefficients=final.coef_[0].tolist())
