"""Compute M04 reference angle-embedding fidelity using bounded NumPy batches."""

import hashlib
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

import numpy as np
from numpy.typing import ArrayLike, NDArray

from needlecast_ml.config import Settings
from needlecast_ml.quantum.feature_maps import FeatureMap, StateMatrix, _angle_states


def fidelity(left: StateMatrix, right: StateMatrix) -> NDArray[np.float64]:
    """Square the state overlaps while keeping the reference column order."""
    overlaps = left @ right.conj().T
    kernel = np.asarray(
        overlaps.real**2 + overlaps.imag**2 if np.iscomplexobj(overlaps) else overlaps.real**2,
        dtype=np.float64,
    )
    return np.clip(kernel, 0.0, 1.0, out=kernel)


def validate_training_kernel(kernel: NDArray[np.float64]) -> None:
    if (
        kernel.ndim != 2
        or kernel.shape[0] != kernel.shape[1]
        or not len(kernel)
        or not np.isfinite(kernel).all()
        or not np.allclose(kernel, kernel.T, rtol=0, atol=1e-10)
        or not np.allclose(np.diag(kernel), 1, rtol=0, atol=1e-10)
    ):
        raise ValueError("The ideal training kernel must be finite, symmetric, and unit diagonal.")


def prepare_states(
    feature_map: FeatureMap,
    inputs: ArrayLike,
    *,
    schema_id: str,
    row_ids: ArrayLike,
    batch_size: int = 256,
    cache_dir: Path | None = None,
) -> tuple[StateMatrix, str]:
    """Store fitted states under the transform, circuit, and exact ordered reference inputs."""
    values = np.ascontiguousarray(inputs, dtype="<f8")
    ids = np.ascontiguousarray(row_ids, dtype="<i8")
    if (
        values.ndim != 2
        or not len(values)
        or values.shape[1] != feature_map.width
        or ids.shape != (len(values),)
        or len(np.unique(ids)) != len(ids)
        or batch_size < 1
        or not np.isfinite(values).all()
        or np.any((values < 0) | (values > np.pi))
    ):
        raise ValueError("State preparation needs valid angles and unique ordered row IDs.")
    key = hashlib.sha256(f"{schema_id}:{feature_map.fingerprint}:{values.shape}".encode())
    key.update(ids.tobytes())
    key.update(values.tobytes())
    fingerprint = key.hexdigest()
    cache = None if cache_dir is None else cache_dir / f"{fingerprint}.npy"
    dtype = np.float64 if feature_map.name == "angle" else np.complex128
    shape = len(values), 1 << feature_map.width
    if cache is not None and cache.is_file():
        cached = np.load(cache, allow_pickle=False)
        if (
            cached.shape != shape
            or cached.dtype != np.dtype(dtype)
            or not np.isfinite(cached).all()
        ):
            raise ValueError("Cached statevectors do not match their feature-map fingerprint.")
        return cached, fingerprint
    states: StateMatrix = (
        np.empty(shape, dtype=np.float64)
        if feature_map.name == "angle"
        else np.empty(shape, dtype=np.complex128)
    )
    for start in range(0, len(values), batch_size):
        states[start : start + batch_size] = feature_map.states(values[start : start + batch_size])
    if cache is not None:
        cache.parent.mkdir(parents=True, exist_ok=True)
        _write_npy(cache, states)
    return states, fingerprint


def _write_npy(cache: Path, data: StateMatrix) -> None:
    with NamedTemporaryFile(dir=cache.parent, suffix=".npy", delete=False) as handle:
        tmp = Path(handle.name)
        try:
            np.save(handle, data, allow_pickle=False)
            handle.close()
            os.replace(tmp, cache)
        finally:
            tmp.unlink(missing_ok=True)


def angle_fidelity_kernel(
    inputs: ArrayLike,
    reference: ArrayLike | None = None,
    *,
    qubit_cap: int | None = None,
    batch_size: int = 128,
    cache_dir: Path | None = None,
) -> NDArray[np.float64]:
    """Return squared state overlaps in reference-row order and optionally cache to .npy."""
    limit = Settings().qubit_cap if qubit_cap is None else qubit_cap
    x = np.ascontiguousarray(inputs, dtype="<f8")
    y = x if reference is None else np.ascontiguousarray(reference, dtype="<f8")
    if (
        x.ndim != 2
        or y.ndim != 2
        or not len(x)
        or not len(y)
        or x.shape[1] != y.shape[1]
        or not 1 <= x.shape[1] <= limit <= 12
        or batch_size < 1
        or not np.isfinite(x).all()
        or not np.isfinite(y).all()
    ):
        raise ValueError("Use finite angle matrices with a shared width within the qubit cap.")

    cache = None
    if cache_dir is not None:
        cache_dir.mkdir(parents=True, exist_ok=True)
        key = hashlib.sha256(f"angle-ry-v1:{x.shape}:{y.shape}".encode())
        key.update(x.tobytes())
        key.update(y.tobytes())
        cache = cache_dir / f"{key.hexdigest()}.npy"
        if cache.is_file():
            return np.load(cache, allow_pickle=False)

    kernel = np.empty((len(x), len(y)))
    for i in range(0, len(x), batch_size):
        left = _angle_states(x[i : i + batch_size])
        for j in range(0, len(y), batch_size):
            right = _angle_states(y[j : j + batch_size])
            kernel[i : i + len(left), j : j + len(right)] = (left @ right.T) ** 2
    np.clip(kernel, 0, 1, out=kernel)

    if cache is not None:
        _write_npy(cache, kernel)
    return kernel
