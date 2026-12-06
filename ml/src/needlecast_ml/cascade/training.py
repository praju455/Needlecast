"""Rebuild the full-data XGBoost screen and fit stage calibration on earlier-fold predictions."""

import hashlib
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from xgboost import XGBClassifier

from needlecast_ml.cascade.ensemble import LogisticScore, fit_combiner
from needlecast_ml.classical.baselines import matched_training_rows
from needlecast_ml.classical.candidates import xgboost_parameters
from needlecast_ml.data.leakage import assert_disjoint, assert_fit_on_train
from needlecast_ml.data.loaders import UlbDataset
from needlecast_ml.data.splits import TimeSplit
from needlecast_ml.features.experiment import FEATURE_NAMES
from needlecast_ml.features.reduction import FrozenTransform, fit_reducer
from needlecast_ml.quantum.kernels import fidelity, prepare_states
from needlecast_ml.quantum.qsvm import QuantumSVM, fit_qsvm

FOLD_STARTS = (0.4, 0.6, 0.8)
XGB_DEPTH = 5


@dataclass(frozen=True)
class Scorers:
    screen: XGBClassifier
    transform: FrozenTransform
    qsvm: QuantumSVM
    calibration: LogisticScore
    combiner: LogisticScore

    def raw_classical(self, inputs: NDArray[np.float64]) -> NDArray[np.float64]:
        return self.screen.predict_proba(inputs)[:, 1].astype(np.float64)

    def raw_quantum(self, inputs: NDArray[np.float64]) -> NDArray[np.float64]:
        angles = self.transform.transform(inputs, FEATURE_NAMES)
        return self.qsvm.score(angles, schema_id=self.qsvm.schema_id)


def _fit_screen(dataset: UlbDataset, rows: NDArray[np.intp], seed: int) -> XGBClassifier:
    labels = dataset.labels[rows]
    fraud = int(labels.sum())
    if not 0 < fraud < len(rows):
        raise ValueError("Each stage fitting window must contain both classes.")
    params = xgboost_parameters(seed, (len(rows) - fraud) / fraud, XGB_DEPTH)
    return XGBClassifier(**params).fit(dataset.features[rows], labels)


def _row_hash(rows: NDArray[np.intp]) -> str:
    return hashlib.sha256(rows.astype("<i8", copy=False).tobytes()).hexdigest()


def fit_stages(
    dataset: UlbDataset,
    split: TimeSplit,
    transform: FrozenTransform,
    qsvm: QuantumSVM,
    *,
    seed: int,
    svm_c: float,
    matched_rows: int,
) -> tuple[Scorers, list[dict[str, object]]]:
    train = split.train
    times = dataset.timestamps[train]
    bounds = [
        int(np.searchsorted(times, times[int(len(train) * fraction)])) for fraction in FOLD_STARTS
    ] + [len(train)]
    provenance = []
    predictions = []
    targets = []
    fold_targets = []
    for start, stop in zip(bounds[:-1], bounds[1:], strict=True):
        fit, target = train[:start], train[start:stop]
        if (
            not len(fit)
            or not len(target)
            or dataset.timestamps[fit[-1]] >= dataset.timestamps[target[0]]
        ):
            raise ValueError("Out-of-fold fit rows must strictly precede the scoring window.")
        sample = matched_training_rows(fit, dataset.labels, seed, matched_rows)
        assert_fit_on_train(sample, fit)
        assert_disjoint(fit, target, split.validation, split.test)
        screen = _fit_screen(dataset, fit, seed)
        fold_transform = fit_reducer(
            dataset.features[sample],
            dataset.labels[sample],
            FEATURE_NAMES,
            method=transform.reducer.method,
            width=transform.width,
            qubit_cap=transform.qubit_cap,
            seed=seed,
        )
        angles = fold_transform.transform(dataset.features[sample], FEATURE_NAMES)
        states, _ = prepare_states(
            qsvm.feature_map, angles, schema_id=fold_transform.schema_id, row_ids=sample
        )
        quantum = fit_qsvm(
            fidelity(states, states),
            states,
            sample,
            qsvm.feature_map,
            fold_transform.schema_id,
            labels=dataset.labels[sample],
            c=svm_c,
        )
        inputs = dataset.features[target]
        predictions.append(
            np.column_stack(
                (
                    screen.predict_proba(inputs)[:, 1],
                    quantum.score(
                        fold_transform.transform(inputs, FEATURE_NAMES),
                        schema_id=fold_transform.schema_id,
                    ),
                )
            )
        )
        targets.append(dataset.labels[target])
        fold_targets.append(target)
        provenance.append(
            {
                "fit_range": [0, start],
                "scored_range": [start, stop],
                "xgb_fit_sha256": _row_hash(fit),
                "qsvm_fit_sha256": _row_hash(sample),
                "scored_sha256": _row_hash(target),
                "scored_fraud": int(dataset.labels[target].sum()),
                "qsvm_fit_fraud": int(dataset.labels[sample].sum()),
                "fit_end_seconds": float(dataset.timestamps[fit[-1]]),
                "scored_start_seconds": float(dataset.timestamps[target[0]]),
                "transform_schema": fold_transform.schema_id,
            }
        )
    assert_disjoint(*fold_targets)
    oof, labels = np.concatenate(predictions), np.concatenate(targets)
    classical, combiner = fit_combiner(oof[:, :1], labels), fit_combiner(oof, labels)
    return (
        Scorers(_fit_screen(dataset, train, seed), transform, qsvm, classical, combiner),
        provenance,
    )
