"""Regression checks for paired noise, drift detection, and local IEEE-CIS ingestion."""

import csv

import numpy as np
import pytest
from needlecast_ml.robustness.ieee import NUMERIC, run_ieee
from needlecast_ml.robustness.noise import sample_overlaps
from needlecast_ml.robustness.shift import (
    PSI_ALERT,
    calibration,
    population_stability,
    quantile_edges,
    time_windows,
)


def test_windows_do_not_split_timestamp_ties():
    times = np.array([0, 0, 1, 1, 2, 2, 2, 3, 4], dtype=float)
    windows = [times[part] for part in time_windows(times)]
    np.testing.assert_array_equal(np.concatenate(windows), times)
    assert all(left[-1] < right[0] for left, right in zip(windows[:-1], windows[1:], strict=True))


def test_reference_bins_detect_injected_drift_and_calibration_error():
    reference = np.linspace(-1, 1, 200)
    assert population_stability(reference, reference) == 0
    assert population_stability(reference, reference + 2) > PSI_ALERT
    scores = np.array([0, 0, 1, 1], dtype=float)
    result = calibration(np.array([0, 0, 1, 1], dtype=np.uint8), scores, quantile_edges(scores))
    assert result["brier"] == result["expected_calibration_error"] == 0


def test_noise_changes_probability_and_finite_shots_reproduce():
    values = np.array([[1.0, 0.0], [0.5, 0.75]])
    width = 3
    result = sample_overlaps(
        values, width=width, depolarization=1, shots=None, rng=np.random.default_rng(1)
    )
    np.testing.assert_array_equal(result, np.full_like(values, 1 / 2**width))
    shots = [
        sample_overlaps(
            values, width=width, depolarization=0.2, shots=128, rng=np.random.default_rng(5)
        )
        for _ in range(2)
    ]
    np.testing.assert_array_equal(*shots)
    assert np.all(shots[0] * 128 == np.round(shots[0] * 128))
    with pytest.raises(ValueError, match="shot count"):
        sample_overlaps(
            values, width=width, depolarization=0, shots=0, rng=np.random.default_rng(1)
        )


def test_ieee_reduction_joins_partial_identity_and_compares_frozen_models(tmp_path):
    tx = tmp_path / "train_transaction.csv"
    identity = tmp_path / "train_identity.csv"
    rng = np.random.default_rng(42)
    with tx.open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["TransactionID", "TransactionDT", "isFraud", *NUMERIC])
        for i in range(450):
            fraud = int(i % 8 == 0)
            fields = rng.normal(size=len(NUMERIC)).tolist()
            fields[0] = 12 + fraud * 8
            if i % 9 == 0:
                fields[4] = ""
            writer.writerow([1000 + i, i // 3, fraud, *fields])
    with identity.open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["TransactionID", "DeviceType"])
        writer.writerows(
            (1000 + i, "desktop" if i % 3 == 0 else "mobile") for i in range(0, 450, 2)
        )
    report = run_ieee(tx, identity)
    assert report["fitted_rows"] == 270
    assert report["identity_matched_rows"] == 225
    assert report["selected_width"] in (4, 8, 10)
    assert 0 <= report["pca_test"]["average_precision"] <= 1
