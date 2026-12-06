"""Simulate an all-zero overlap measurement with global depolarization and finite shots."""

import numpy as np

from needlecast_ml.robustness.shift import FloatArray


def sample_overlaps(
    fidelity: FloatArray,
    *,
    width: int,
    depolarization: float,
    shots: int | None,
    rng: np.random.Generator,
) -> FloatArray:
    """Apply a global state mixture at the output of the overlap circuit."""
    if not 1 <= width <= 12 or not 0 <= depolarization <= 1:
        raise ValueError("Provide a valid circuit width and depolarization in [0, 1].")
    if not np.isfinite(fidelity).all() or np.any((fidelity < 0) | (fidelity > 1)):
        raise ValueError("The input fidelities must lie in [0, 1].")
    if shots is not None and shots < 1:
        raise ValueError("The shot count must be positive.")
    observed = (1 - depolarization) * fidelity + depolarization / 2**width
    if shots is None:
        return observed
    return rng.binomial(shots, observed).astype(float) / shots
