"""Define circuit feature maps with exact, batched NumPy statevectors."""

import hashlib
import json
from dataclasses import asdict, dataclass
from itertools import combinations, pairwise
from typing import Literal

import numpy as np
from numpy.typing import ArrayLike, NDArray

MapName = Literal["angle", "zz", "iqp"]
StateMatrix = NDArray[np.float64] | NDArray[np.complex128]


def _angle_states(angles: NDArray[np.float64]) -> NDArray[np.float64]:
    states = np.ones((len(angles), 1))
    for column in angles.T:
        single = np.stack((np.cos(column / 2), np.sin(column / 2)), axis=1)
        states = (states[:, :, None] * single[:, None, :]).reshape(len(angles), -1)
    return states


def _hadamards(states: NDArray[np.complex128], width: int) -> NDArray[np.complex128]:
    transformed = states.copy()
    for wire in range(width):
        span = 1 << wire
        pairs = transformed.reshape(len(states), -1, 2, span)
        first, second = pairs[:, :, 0, :].copy(), pairs[:, :, 1, :]
        pairs[:, :, 0, :] = first + second
        pairs[:, :, 1, :] = first - second
    return transformed / np.sqrt(1 << width)


@dataclass(frozen=True)
class FeatureMap:
    name: MapName
    width: int
    bandwidth: float = 1.0

    def __post_init__(self) -> None:
        if self.name not in ("angle", "zz", "iqp") or not 1 <= self.width <= 12:
            raise ValueError("Use angle, zz, or iqp with a width in [1, 12].")
        if not np.isfinite(self.bandwidth) or self.bandwidth <= 0:
            raise ValueError("Feature-map bandwidth must be finite and positive.")

    @property
    def fingerprint(self) -> str:
        settings = {
            **asdict(self),
            "implementation": "needlecast-feature-maps-v1",
            "simulator": "numpy-exact-statevector",
            "precision": "float64" if self.name == "angle" else "complex128",
            "wire_order": "big-endian",
        }
        return hashlib.sha256(json.dumps(settings, sort_keys=True).encode()).hexdigest()

    @property
    def interaction_pairs(self) -> list[tuple[int, int]]:
        if self.name == "angle":
            return []
        if self.name == "zz":
            return list(pairwise(range(self.width)))
        return list(combinations(range(self.width), 2))

    def scaled_angles(self, inputs: ArrayLike) -> NDArray[np.float64]:
        angles = np.asarray(inputs, dtype=np.float64)
        if (
            angles.ndim != 2
            or not len(angles)
            or angles.shape[1] != self.width
            or not np.isfinite(angles).all()
            or np.any((angles < 0) | (angles > np.pi))
        ):
            raise ValueError("Feature-map inputs must be ordered angles in [0, π].")
        return angles * self.bandwidth

    def states(self, inputs: ArrayLike) -> StateMatrix:
        scaled = self.scaled_angles(inputs)
        if self.name == "angle":
            return _angle_states(scaled)

        indices = np.arange(1 << self.width, dtype=np.int64)
        shifts = np.arange(self.width - 1, -1, -1, dtype=np.int64)
        signs = (1 - 2 * ((indices[:, None] >> shifts) & 1)).astype(np.float64)
        pairs = self.interaction_pairs
        phase = scaled @ signs.T
        if pairs:
            left, right = zip(*pairs, strict=True)
            phase += (scaled[:, left] * scaled[:, right] / np.pi) @ (
                signs[:, left] * signs[:, right]
            ).T
        diagonal = np.exp(-0.5j * phase)
        states = diagonal / np.sqrt(1 << self.width)
        return states if self.name == "zz" else _hadamards(states, self.width) * diagonal


def make_feature_map(name: MapName, width: int, bandwidth: float = 1.0) -> FeatureMap:
    return FeatureMap(name, width, bandwidth)
