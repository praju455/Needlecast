"""Benchmark a classical screen on ordered synthetic mobile-money transactions."""

import csv
import platform
from pathlib import Path
from time import perf_counter

import numpy as np
import xgboost
from numpy.typing import NDArray

from needlecast_ml.classical.candidates import xgboost_parameters
from needlecast_ml.data.benchmark_sources import benchmark_csv, file_sha256, row_hash
from needlecast_ml.data.splits import chronological_split
from needlecast_ml.evaluation.metrics import frozen_threshold_metrics, select_fpr_threshold

PAYSIM_MEMBER = "PS_20174392719_1491204439457_log.csv"
KINDS = ("CASH_IN", "CASH_OUT", "DEBIT", "PAYMENT", "TRANSFER")
SEED = 42
BATCH = 8192
REPEATS = 3


def _read(path: Path) -> NDArray:
    names = ("step", "type", "amount", "isFraud")
    lookup = {name: index for index, name in enumerate(KINDS)}
    columns = np.dtype([("time", "<i4"), ("kind", "u1"), ("amount", "<f8"), ("label", "u1")])
    with benchmark_csv(path, PAYSIM_MEMBER) as source:
        reader = csv.reader(source)
        header = next(reader)
        if not set(names).issubset(header):
            raise ValueError("The PaySim export is missing required columns.")
        step, kind, amount, label = [header.index(name) for name in names]

        def records():
            for row in reader:
                yield int(row[step]), lookup[row[kind]], float(row[amount]), int(row[label])

        rows = np.fromiter(records(), dtype=columns)
    if (
        not len(rows)
        or np.any(rows["time"] < 0)
        or np.any(np.diff(rows["time"]) < 0)
        or not np.isfinite(rows["amount"]).all()
        or np.any(rows["amount"] < 0)
        or not np.isin(rows["label"], (0, 1)).all()
    ):
        raise ValueError("PaySim rows must be chronological and contain valid amounts and labels.")
    return rows


def _features(rows: NDArray) -> NDArray[np.float32]:
    data = np.empty((len(rows), 1 + len(KINDS)), dtype=np.float32)
    data[:, 0] = np.log1p(rows["amount"])
    data[:, 1:] = rows["kind"][:, None] == np.arange(len(KINDS))
    return data


def _score(model: xgboost.XGBClassifier, rows: NDArray) -> NDArray[np.float64]:
    scores = np.empty(len(rows), dtype=np.float64)
    for start in range(0, len(rows), BATCH):
        batch = rows[start : start + BATCH]
        scores[start : start + len(batch)] = model.predict_proba(_features(batch))[:, 1]
    return scores


def _peak_memory() -> int | None:
    try:
        import resource
    except ImportError:
        return None
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return rss if platform.system() == "Darwin" else rss * 1024


def run_paysim(path: Path) -> dict[str, object]:
    started = perf_counter()
    provenance = file_sha256(path)
    rows = _read(path)
    load_seconds = perf_counter() - started
    times, labels = rows["time"], rows["label"]
    split = chronological_split(times, labels)
    train_ids = split.train[
        np.linspace(0, len(split.train) - 1, min(250_000, len(split.train)), dtype=int)
    ]
    train = rows[train_ids]
    positive = int(train["label"].sum())
    if not 0 < positive < len(train):
        raise ValueError("PaySim training sample needs both classes.")
    parameters = xgboost_parameters(SEED, (len(train) - positive) / positive, 5)
    start = perf_counter()
    screen = xgboost.XGBClassifier(**parameters).fit(_features(train), train["label"])
    training_seconds = perf_counter() - start
    validation = rows[split.validation]
    scored = _score(screen, validation)
    threshold = select_fpr_threshold(validation["label"], scored, 0.001)
    test = rows[split.test]
    scored = _score(screen, test)
    windows = {}
    for key in ("train", "validation", "test"):
        ids = getattr(split, key)
        windows[key] = {
            "rows": len(ids),
            "fraud": int(labels[ids].sum()),
            "first_step": int(times[ids[0]]),
            "last_step": int(times[ids[-1]]),
            "row_sha256": row_hash(ids),
        }
    workloads = []
    for size in sorted({min(len(test), target) for target in (10_000, 100_000, 1_000_000)}):
        inputs = test[:size]
        durations = []
        for _ in range(REPEATS):
            start = perf_counter()
            observed = _score(screen, inputs)
            durations.append(perf_counter() - start)
            np.testing.assert_array_equal(observed, scored[:size])
        workloads.append(
            {
                "rows": size,
                "row_sha256": row_hash(split.test[:size]),
                "seconds": durations,
                "median_rows_per_second": float(size / np.median(durations)),
            }
        )
    return {
        "schema_version": 1,
        "experiment": "paysim-classical-cpu-scale",
        "source": "https://www.kaggle.com/datasets/ealaxi/paysim1",
        "input_sha256": provenance,
        "rows": len(rows),
        "fraud": int(labels.sum()),
        "windows": windows,
        "train_sample_rows": len(train),
        "train_sample_fraud": positive,
        "train_sample_sha256": row_hash(train_ids),
        "features": ["log1p_amount", *KINDS],
        "excluded": ["account_identifiers", "balances", "isFlaggedFraud", "step_as_a_feature"],
        "parameters": parameters,
        "fpr_cap": 0.001,
        "frozen_threshold": threshold,
        "test_metrics": frozen_threshold_metrics(test["label"], scored, threshold),
        "load_seconds": load_seconds,
        "training_seconds": training_seconds,
        "batch_rows": BATCH,
        "peak_process_rss_bytes": _peak_memory(),
        "workloads": workloads,
        "software": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "numpy": np.__version__,
            "xgboost": xgboost.__version__,
        },
    }
