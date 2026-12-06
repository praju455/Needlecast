"""Read the ULB credit card CSV and bind its rows to the exact input bytes."""

import csv
import hashlib
import io
from collections.abc import Iterator
from dataclasses import dataclass
from itertools import chain
from pathlib import Path

import numpy as np
from numpy.typing import NDArray

ULB_SOURCE = "https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud"
ULB_COLUMNS = ("Time", *(f"V{index}" for index in range(1, 29)), "Amount", "Class")


@dataclass(frozen=True)
class UlbDataset:
    """Arrays in source order. Each row ID is its zero-based CSV record position."""

    version: str
    sha256: str
    timestamps: NDArray[np.float64]
    features: NDArray[np.float64]
    labels: NDArray[np.uint8]


def _ordered_rows(reader: Iterator[list[str]], order: list[int]) -> Iterator[list[float]]:
    for record, row in enumerate(reader, start=1):
        if len(row) != len(ULB_COLUMNS):
            raise ValueError(f"ULB data record {record}: expected {len(ULB_COLUMNS)} values.")
        try:
            yield [float(row[index]) for index in order]
        except ValueError as error:
            raise ValueError(f"ULB data record {record}: all values must be numeric.") from error


def load_ulb(path: Path, *, version: str, expected_sha256: str | None = None) -> UlbDataset:
    """Load a local CSV without dropping, reordering, or imputing records."""
    version = version.strip()
    if not version:
        raise ValueError("A ULB dataset version is required.")

    snapshot = path.read_bytes()
    checksum = hashlib.sha256(snapshot).hexdigest()
    if expected_sha256 is not None and checksum != expected_sha256.strip().lower():
        raise ValueError(f"ULB SHA-256 mismatch. Actual checksum: {checksum}.")

    with io.TextIOWrapper(io.BytesIO(snapshot), encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        try:
            header = next(reader, [])
            if len(header) != len(ULB_COLUMNS) or set(header) != set(ULB_COLUMNS):
                raise ValueError(
                    "ULB CSV must contain Time, V1–V28, Amount, and Class exactly once."
                )
            order = [header.index(column) for column in ULB_COLUMNS]
            values = np.fromiter(
                chain.from_iterable(_ordered_rows(reader, order)), dtype=np.float64
            ).reshape(-1, len(ULB_COLUMNS))
        except csv.Error as error:
            raise ValueError(f"Malformed ULB CSV at line {reader.line_num}: {error}") from error

    if not values.size:
        raise ValueError("ULB CSV has no transaction records.")
    if not np.isfinite(values).all():
        raise ValueError("ULB CSV must contain only finite values.")
    if (values[:, (0, -2)] < 0).any():
        raise ValueError("ULB Time and Amount must be nonnegative.")
    if not np.isin(values[:, -1], (0, 1)).all():
        raise ValueError("ULB Class must be binary (0 or 1).")

    return UlbDataset(
        version, checksum, values[:, 0], values[:, 1:-1], values[:, -1].astype(np.uint8)
    )
