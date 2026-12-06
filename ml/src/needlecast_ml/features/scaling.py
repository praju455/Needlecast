"""Map ordered reduced features to circuit angles using frozen training bounds."""

from typing import Self

import numpy as np
from numpy.typing import ArrayLike, NDArray
from pydantic import model_validator

from needlecast_ml.evaluation.artifacts import Record


def feature_matrix(values: ArrayLike, width: int | None = None) -> NDArray[np.float64]:
    matrix = np.asarray(values, dtype=np.float64)
    if matrix.ndim != 2 or not matrix.shape[0] or not matrix.shape[1]:
        raise ValueError("Provide a nonempty two-dimensional feature matrix.")
    if (width is not None and matrix.shape[1] != width) or not np.isfinite(matrix).all():
        raise ValueError("Feature dimensions and finite values must match the fitted schema.")
    return matrix


class AngleScaler(Record):
    minimum: list[float]
    maximum: list[float]

    @model_validator(mode="after")
    def validate_bounds(self) -> Self:
        if not self.minimum or len(self.minimum) != len(self.maximum):
            raise ValueError("Angle bounds must have matching nonzero widths.")
        if any(low > high for low, high in zip(self.minimum, self.maximum, strict=True)):
            raise ValueError("An angle minimum exceeds its maximum.")
        return self

    def transform(self, values: ArrayLike) -> NDArray[np.float64]:
        matrix = feature_matrix(values, len(self.minimum))
        low, high = np.asarray(self.minimum), np.asarray(self.maximum)
        width = high - low
        normalized = np.divide(
            np.clip(matrix, low, high) - low,
            width,
            out=np.zeros_like(matrix),
            where=width != 0,
        )
        return np.clip(normalized * np.pi, 0, np.pi)

    def clipping_rates(self, values: ArrayLike) -> list[float]:
        matrix = feature_matrix(values, len(self.minimum))
        return np.mean((matrix < self.minimum) | (matrix > self.maximum), axis=0).tolist()


def fit_angle_scaler(train_values: ArrayLike) -> AngleScaler:
    train = feature_matrix(train_values)
    return AngleScaler(minimum=train.min(axis=0).tolist(), maximum=train.max(axis=0).tolist())
