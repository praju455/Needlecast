"""Encode IEEE-CIS rows the same way in training and serving."""

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

HOUR = "hour"


def encode(rows: Sequence[Mapping[str, Any]], columns: list[str], categories: dict) -> np.ndarray:
    """Return one row per record. A blank or unseen value stays missing and is never guessed."""
    matrix = np.full((len(rows), len(columns)), np.nan, dtype=np.float32)
    for i, row in enumerate(rows):
        for j, name in enumerate(columns):
            if name == HOUR:
                time = _number(row.get("TransactionDT"))
                matrix[i, j] = np.nan if np.isnan(time) else (time // 3600) % 24
                continue
            value = row.get(name)
            if name in categories:
                matrix[i, j] = categories[name].get(str(value), np.nan)
            else:
                matrix[i, j] = _number(value)
    return matrix


def _number(value: Any) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return np.nan
    return number if np.isfinite(number) else np.nan


def coverage(matrix: np.ndarray, gains: np.ndarray) -> np.ndarray:
    """Share of the model's total split gain that each row has a value for."""
    return (~np.isnan(matrix) * gains).sum(axis=1) / gains.sum()
