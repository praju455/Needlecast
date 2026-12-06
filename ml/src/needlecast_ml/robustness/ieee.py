"""Evaluate train-only feature reduction on a locally approved IEEE-CIS snapshot."""

import csv
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from needlecast_ml.data.benchmark_sources import benchmark_csv, file_sha256, row_hash
from needlecast_ml.data.splits import chronological_split
from needlecast_ml.evaluation.metrics import frozen_threshold_metrics, select_fpr_threshold
from needlecast_ml.features.reduction import fit_reducer

NUMERIC = ("TransactionAmt", *(f"V{i}" for i in range(1, 41)))
FEATURES = (*NUMERIC, "IdentityMatched", "Desktop", "Mobile")
WIDTHS = (4, 8, 10)
SEED = 42


def _read_identity(path: Path) -> dict[int, str]:
    identities: dict[int, str] = {}
    with benchmark_csv(path, "train_identity.csv") as stream:
        reader = csv.DictReader(stream)
        if not {"TransactionID", "DeviceType"}.issubset(reader.fieldnames or []):
            raise ValueError("IEEE-CIS identity data needs TransactionID and DeviceType.")
        for row in reader:
            key = int(row["TransactionID"])
            if key in identities:
                raise ValueError("IEEE-CIS identity data contains duplicate transaction keys.")
            identities[key] = row["DeviceType"].strip().lower()
    return identities


def _read_transactions(path: Path, identities: dict[int, str]) -> NDArray:
    columns = np.dtype(
        [
            ("id", "<i8"),
            ("time", "<i8"),
            ("label", "u1"),
            ("features", "<f4", (len(FEATURES),)),
        ]
    )
    with benchmark_csv(path, "train_transaction.csv") as stream:
        reader = csv.reader(stream)
        header = next(reader)
        required = ("TransactionID", "TransactionDT", "isFraud", *NUMERIC)
        if not set(required).issubset(header):
            raise ValueError("IEEE-CIS transactions are missing required columns.")
        id_pos, time_pos, label_pos, *feature_pos = [header.index(name) for name in required]

        def records():
            for row in reader:
                key = int(row[id_pos])
                device = identities.get(key)
                values = [float(row[i]) if row[i].strip() else np.nan for i in feature_pos]
                yield (
                    key,
                    int(row[time_pos]),
                    int(row[label_pos]),
                    [*values, device is not None, device == "desktop", device == "mobile"],
                )

        transactions = np.fromiter(records(), dtype=columns)
    ids = transactions["id"]
    if not len(ids) or len(np.unique(ids)) != len(ids):
        raise ValueError("IEEE-CIS transactions must have unique transaction keys.")
    return transactions


def run_ieee(transaction_path: Path, identity_path: Path) -> dict[str, object]:
    records = _read_transactions(transaction_path, _read_identity(identity_path))
    timestamps, labels = records["time"], records["label"]
    split = chronological_split(timestamps, labels)
    # A deterministic chronological sample caps reduction fit resources.
    fit = split.train[
        np.linspace(0, len(split.train) - 1, min(100_000, len(split.train)), dtype=int)
    ]
    if len(np.unique(labels[fit])) != 2:
        raise ValueError("The fitted IEEE-CIS training sample must contain both classes.")
    values = records["features"]
    imputer = SimpleImputer(strategy="median", keep_empty_features=True).fit(values[fit])
    train, validation = (imputer.transform(values[ids]) for ids in (fit, split.validation))
    baseline = make_pipeline(
        StandardScaler(), LogisticRegression(max_iter=500, class_weight="balanced")
    )
    baseline.fit(train, labels[fit])
    base_scores = baseline.predict_proba(validation)[:, 1]
    choices = []
    for width in WIDTHS:
        frozen = fit_reducer(
            train, labels[fit], FEATURES, method="pca", width=width, qubit_cap=10, seed=SEED
        )
        model = LogisticRegression(max_iter=500, class_weight="balanced").fit(
            frozen.transform(train, FEATURES), labels[fit]
        )
        scores = model.predict_proba(frozen.transform(validation, FEATURES))[:, 1]
        choices.append(
            (
                float(average_precision_score(labels[split.validation], scores)),
                width,
                frozen,
                model,
                scores,
            )
        )
    score, width, frozen, model, validation_scores = max(
        choices, key=lambda item: (item[0], -item[1])
    )
    base_threshold = select_fpr_threshold(labels[split.validation], base_scores, 0.001)
    pca_threshold = select_fpr_threshold(labels[split.validation], validation_scores, 0.001)
    test = imputer.transform(values[split.test])
    return {
        "schema_version": 1,
        "experiment": "ieee-cis-chronological-reduction",
        "source": "https://www.kaggle.com/c/ieee-fraud-detection/data",
        "transactions_sha256": file_sha256(transaction_path),
        "identity_sha256": file_sha256(identity_path),
        "feature_names": FEATURES,
        "fitted_rows": len(fit),
        "fit_row_sha256": row_hash(fit),
        "identity_matched_rows": int(values[:, len(NUMERIC)].sum()),
        "windows": {
            name: {
                "rows": len(ids),
                "fraud": int(labels[ids].sum()),
                "start": int(timestamps[ids[0]]),
                "end": int(timestamps[ids[-1]]),
                "row_sha256": row_hash(ids),
            }
            for name, ids in (
                ("train", split.train),
                ("validation", split.validation),
                ("test", split.test),
            )
        },
        "validation_pca_sweep": [
            {"width": candidate, "average_precision": ap} for ap, candidate, *_ in choices
        ],
        "selected_width": width,
        "selected_validation_average_precision": score,
        "base_threshold": base_threshold,
        "pca_threshold": pca_threshold,
        "base_test": frozen_threshold_metrics(
            labels[split.test], baseline.predict_proba(test)[:, 1], base_threshold
        ),
        "pca_test": frozen_threshold_metrics(
            labels[split.test],
            model.predict_proba(frozen.transform(test, FEATURES))[:, 1],
            pca_threshold,
        ),
    }
