"""Define the fixed model and tuning budgets for M02."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol

import numpy as np
from numpy.typing import NDArray
from sklearn.ensemble import RandomForestClassifier
from sklearn.kernel_approximation import RBFSampler
from sklearn.linear_model import LogisticRegression
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from needlecast_ml.classical.anomaly import anomaly_scores

Features = NDArray[np.float64]
Labels = NDArray[np.uint8]
Parameters = dict[str, str | int | float]


class Classifier(Protocol):
    def fit(self, features: Features, labels: Labels) -> object: ...

    def predict_proba(self, features: Features) -> Features: ...


@dataclass(frozen=True)
class Candidate:
    fit: Callable[[Features, Labels], object]
    scores: Callable[[Features], Features]
    parameters: Parameters

    @classmethod
    def classifier(cls, estimator: Classifier, parameters: Parameters) -> "Candidate":
        def scores(features: Features) -> Features:
            return estimator.predict_proba(features)[:, 1]

        return cls(estimator.fit, scores, parameters)


def xgboost_parameters(seed: int, scale_pos_weight: float, depth: int) -> Parameters:
    return {
        "objective": "binary:logistic",
        "tree_method": "hist",
        "n_estimators": 150,
        "learning_rate": 0.1,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "scale_pos_weight": scale_pos_weight,
        "n_jobs": 2,
        "random_state": seed,
        "max_depth": depth,
    }


def initial_candidates(
    xgb_classifier: Callable[..., Classifier], seed: int, scale_pos_weight: float
) -> dict[str, list[Candidate]]:
    logistic: Parameters = {"solver": "lbfgs", "max_iter": 1000, "class_weight": "balanced"}
    xgb_settings = [xgboost_parameters(seed, scale_pos_weight, depth) for depth in (3, 5)]
    return {
        "logistic_regression": [
            Candidate.classifier(
                make_pipeline(StandardScaler(), LogisticRegression(**logistic, C=c)),
                {**logistic, "C": c, "preprocessing": "StandardScaler"},
            )
            for c in (0.1, 1.0, 10.0)
        ],
        "xgboost": [
            Candidate.classifier(xgb_classifier(**params), params) for params in xgb_settings
        ],
    }


def matched_candidates(seed: int) -> dict[str, list[Candidate]]:
    forest: Parameters = {
        "n_estimators": 120,
        "class_weight": "balanced",
        "random_state": seed,
        "n_jobs": 1,
    }
    mlp: Parameters = {
        "solver": "lbfgs",
        "random_state": seed,
        "max_iter": 1500,
        "max_fun": 20000,
        "tol": 0.001,
    }
    return {
        "random_forest": [
            Candidate.classifier(
                RandomForestClassifier(**forest, max_depth=depth), {**forest, "max_depth": depth}
            )
            for depth in (6, 12)
        ],
        "rbf_svm": [
            Candidate.classifier(
                make_pipeline(
                    StandardScaler(),
                    SVC(
                        C=c,
                        gamma="scale",
                        class_weight="balanced",
                        probability=True,
                        random_state=seed,
                    ),
                ),
                {
                    "C": c,
                    "gamma": "scale",
                    "class_weight": "balanced",
                    "probability": "enabled",
                    "random_state": seed,
                    "preprocessing": "StandardScaler",
                },
            )
            for c in (1.0, 10.0)
        ],
        "random_fourier_features": [
            Candidate.classifier(
                make_pipeline(
                    StandardScaler(),
                    RBFSampler(gamma=gamma, n_components=128, random_state=seed),
                    LogisticRegression(class_weight="balanced", max_iter=1000),
                ),
                {
                    "gamma": gamma,
                    "n_components": 128,
                    "random_state": seed,
                    "solver": "lbfgs",
                    "C": 1.0,
                    "class_weight": "balanced",
                    "max_iter": 1000,
                    "preprocessing": "StandardScaler",
                },
            )
            for gamma in (0.03, 0.1)
        ],
        "isolation_forest": [
            Candidate(
                *anomaly_scores(seed, max_samples),
                {
                    "n_estimators": 100,
                    "max_samples": max_samples,
                    "random_state": seed,
                    "n_jobs": 1,
                    "score": "negative score_samples",
                },
            )
            for max_samples in (128, 256)
        ],
        "mlp": [
            Candidate.classifier(
                make_pipeline(
                    StandardScaler(), MLPClassifier(**mlp, hidden_layer_sizes=(24,), alpha=alpha)
                ),
                {
                    **mlp,
                    "hidden_layer_sizes": "(24,)",
                    "activation": "relu",
                    "alpha": alpha,
                    "preprocessing": "StandardScaler",
                },
            )
            for alpha in (0.01, 0.1)
        ],
    }
