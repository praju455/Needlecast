"""Train an exact fidelity SVM and persist support states in inference column order."""

from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO, cast

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import expit
from sklearn.svm import SVC, OneClassSVM

from needlecast_ml.quantum.feature_maps import FeatureMap, MapName, StateMatrix, make_feature_map
from needlecast_ml.quantum.kernels import fidelity, validate_training_kernel


@dataclass(frozen=True)
class QuantumSVM:
    feature_map: FeatureMap
    schema_id: str
    support_row_ids: NDArray[np.int64]
    support_states: StateMatrix
    coefficients: NDArray[np.float64]
    intercept: float

    def score(
        self, angles: ArrayLike, *, schema_id: str, batch_size: int = 256
    ) -> NDArray[np.float64]:
        if schema_id != self.schema_id or batch_size < 1:
            raise ValueError(
                "QSVM scoring requires its fitted transform schema and a positive batch size."
            )
        values = np.asarray(angles, dtype=np.float64)
        if values.ndim != 2 or not len(values) or values.shape[1] != self.feature_map.width:
            raise ValueError("QSVM scoring requires a nonempty matrix at the fitted width.")
        scores = np.empty(len(values))
        for start in range(0, len(values), batch_size):
            chunk = self.feature_map.states(values[start : start + batch_size])
            overlaps = fidelity(chunk, self.support_states)
            scores[start : start + len(chunk)] = expit(
                overlaps @ self.coefficients + self.intercept
            )
        return scores

    def save(self, path: Path) -> None:
        np.savez_compressed(
            path,
            schema_version=1,
            map_name=self.feature_map.name,
            width=self.feature_map.width,
            bandwidth=self.feature_map.bandwidth,
            map_fingerprint=self.feature_map.fingerprint,
            schema_id=self.schema_id,
            support_row_ids=self.support_row_ids,
            support_states=self.support_states,
            coefficients=self.coefficients,
            intercept=self.intercept,
        )

    @classmethod
    def load(cls, path: Path | BinaryIO) -> "QuantumSVM":
        with np.load(path, allow_pickle=False) as archive:
            feature_map = make_feature_map(
                cast(MapName, archive["map_name"].item()),
                int(archive["width"].item()),
                float(archive["bandwidth"].item()),
            )
            if (
                archive["schema_version"].item() != 1
                or archive["map_fingerprint"].item() != feature_map.fingerprint
            ):
                raise ValueError("Unsupported QSVM asset version or feature-map fingerprint.")
            ids, states, coefficients = (
                archive["support_row_ids"],
                archive["support_states"],
                archive["coefficients"],
            )
            intercept = float(archive["intercept"].item())
            schema_id = str(archive["schema_id"].item())
        if (
            ids.ndim != 1
            or not len(ids)
            or ids.dtype.kind not in "iu"
            or len(np.unique(ids)) != len(ids)
            or np.any(ids < 0)
            or states.shape != (len(ids), 1 << feature_map.width)
            or states.dtype
            != np.dtype(np.float64 if feature_map.name == "angle" else np.complex128)
            or not np.isfinite(states).all()
            or not np.allclose(np.linalg.norm(states, axis=1), 1)
            or coefficients.shape != ids.shape
            or not np.isfinite(coefficients).all()
            or not np.isfinite(intercept)
            or not schema_id
        ):
            raise ValueError("QSVM asset support states, row order, or coefficients are invalid.")
        return cls(feature_map, schema_id, ids, states, coefficients, intercept)


def fit_qsvm(
    kernel: NDArray[np.float64],
    states: StateMatrix,
    row_ids: ArrayLike,
    feature_map: FeatureMap,
    schema_id: str,
    *,
    labels: ArrayLike | None = None,
    c: float = 1.0,
) -> QuantumSVM:
    """Fit binary supervision, or a one-class novelty model when labels are omitted."""
    validate_training_kernel(kernel)
    ids = np.asarray(row_ids, dtype=np.int64)
    if (
        ids.shape != (len(kernel),)
        or states.shape != (len(kernel), 1 << feature_map.width)
        or len(np.unique(ids)) != len(ids)
    ):
        raise ValueError("Kernel rows, fitted states, and reference IDs must align.")
    if labels is None:
        estimator = OneClassSVM(kernel="precomputed", nu=0.05).fit(kernel)
        direction = -1
    else:
        target = np.asarray(labels)
        if target.shape != ids.shape or set(target.tolist()) != {0, 1}:
            raise ValueError("QSVM requires both classes in the ordered training labels.")
        estimator = SVC(kernel="precomputed", C=c, class_weight="balanced").fit(kernel, target)
        direction = 1
    support = estimator.support_
    dual = direction * estimator.dual_coef_.ravel()
    intercept = float(direction * estimator.intercept_[0])
    check = kernel[:32]
    np.testing.assert_allclose(
        check[:, support] @ dual + intercept,
        direction * estimator.decision_function(check).ravel(),
        rtol=1e-8,
        atol=1e-9,
    )
    return QuantumSVM(feature_map, schema_id, ids[support], states[support], dual, intercept)
