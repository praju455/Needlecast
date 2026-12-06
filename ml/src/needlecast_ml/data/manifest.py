"""Freeze ULB row membership and report class balance in chronological windows."""

import hashlib
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal, TypedDict

import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel, StrictInt

from needlecast_ml.data.leakage import assert_disjoint
from needlecast_ml.data.loaders import ULB_COLUMNS, ULB_SOURCE, UlbDataset, load_ulb
from needlecast_ml.data.splits import TimeSplit, chronological_split

TRAIN_FRACTION = 0.60
VALIDATION_FRACTION = 0.20


class _DatasetIdentity(BaseModel):
    version: str
    sha256: str


class _RowIds(BaseModel):
    train: list[StrictInt]
    validation: list[StrictInt]
    test: list[StrictInt]


class _FrozenManifest(BaseModel):
    schema_version: Literal[1]
    dataset: _DatasetIdentity
    row_ids: _RowIds


def load_frozen_ulb(csv_path: Path, manifest_path: Path) -> tuple[UlbDataset, TimeSplit, str]:
    """Reload the exact dataset and reject row IDs outside the frozen split policy."""
    payload = manifest_path.read_bytes()
    manifest = _FrozenManifest.model_validate_json(payload)
    dataset = load_ulb(
        csv_path, version=manifest.dataset.version, expected_sha256=manifest.dataset.sha256
    )
    split = chronological_split(
        dataset.timestamps, dataset.labels, TRAIN_FRACTION, VALIDATION_FRACTION
    )
    for name in ("train", "validation", "test"):
        if getattr(manifest.row_ids, name) != getattr(split, name).tolist():
            raise ValueError(f"Frozen ULB {name} row IDs do not match the chronological split.")
    return dataset, split, hashlib.sha256(payload).hexdigest()


class WindowStats(TypedDict):
    transactions: int
    fraud_transactions: int
    fraud_rate: float
    start_seconds: float
    end_seconds: float


def freeze_ulb_splits(dataset: UlbDataset, output: Path) -> dict[str, WindowStats]:
    """Write one deterministic manifest and refuse to replace a different freeze."""
    split = chronological_split(
        dataset.timestamps, dataset.labels, TRAIN_FRACTION, VALIDATION_FRACTION
    )
    partitions = {"train": split.train, "validation": split.validation, "test": split.test}
    assert_disjoint(*partitions.values())

    report: dict[str, WindowStats] = {}
    windows: dict[str, slice | NDArray[np.intp]] = {"all": slice(None), **partitions}
    for name, rows in windows.items():
        times = dataset.timestamps[rows]
        count = len(times)
        fraud = int(np.count_nonzero(dataset.labels[rows]))
        report[name] = {
            "transactions": count,
            "fraud_transactions": fraud,
            "fraud_rate": fraud / count,
            "start_seconds": float(times.min(axis=0)),
            "end_seconds": float(times.max(axis=0)),
        }

    manifest = {
        "schema_version": 1,
        "dataset": {
            "source_url": ULB_SOURCE,
            "version": dataset.version,
            "sha256": dataset.sha256,
            "columns": ULB_COLUMNS,
            "label": "Class (1 = fraud, 0 = legitimate)",
            "time_unit": "seconds since the first transaction in the release",
        },
        "split_policy": {
            "train_fraction": TRAIN_FRACTION,
            "validation_fraction": VALIDATION_FRACTION,
            "validation_starts_at_seconds": report["validation"]["start_seconds"],
            "test_starts_at_seconds": report["test"]["start_seconds"],
            "timestamp_ties": "Keep all rows at a cutoff in the later window, in source order.",
            "row_id": "Zero-based data record position in the exact CSV, after the header.",
            "label_availability": "Retrospective labels. The release has no label timestamps.",
            "eligibility_cutoff_seconds": None,
            "label_maturity_gap_seconds": None,
        },
        "report": report,
        "row_ids": {name: rows.tolist() for name, rows in partitions.items()},
    }

    payload = (json.dumps(manifest, separators=(",", ":")) + "\n").encode()
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as directory:
        candidate = Path(directory) / "manifest.json"
        candidate.write_bytes(payload)
        try:
            os.link(candidate, output)
        except FileExistsError:
            if output.read_bytes() != payload:
                raise ValueError(
                    f"A different manifest already exists at {output}. Use a new path."
                ) from None
    return report
