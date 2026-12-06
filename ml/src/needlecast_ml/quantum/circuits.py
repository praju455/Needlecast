"""Compile and export the same feature-map gates used by the NumPy simulator."""

from pathlib import Path
from typing import TYPE_CHECKING, Annotated, Self

import numpy as np
from numpy.typing import ArrayLike
from pydantic import Field, model_validator

from needlecast_ml.evaluation.artifacts import Probability, Record
from needlecast_ml.evaluation.baseline_report import Checksum
from needlecast_ml.quantum.feature_maps import FeatureMap
from needlecast_ml.quantum.kernels import fidelity

if TYPE_CHECKING:
    from qiskit import QuantumCircuit

BASIS_GATES = ("rz", "sx", "x", "cx")
TRANSPILE_SEED = 42


class GateSummary(Record):
    depth: int
    gate_count: int
    two_qubit_gate_count: int
    operations: dict[str, int]

    @model_validator(mode="after")
    def verify_counts(self) -> Self:
        if (
            self.gate_count != sum(self.operations.values())
            or not 0 <= self.depth <= self.gate_count
            or not 0 <= self.two_qubit_gate_count <= self.gate_count
        ):
            raise ValueError("Circuit gate counts and depth must agree.")
        return self


class CircuitGraphic(GateSummary):
    svg: Annotated[str, Field(pattern=r"^[a-z]+-(raw|transpiled)\.svg$")]


class OverlapGraphics(Record):
    raw: CircuitGraphic
    transpiled: CircuitGraphic


class CircuitDiagnostics(Record):
    width: Annotated[int, Field(ge=1, le=12)]
    bandwidth: Annotated[float, Field(gt=0)]
    map_fingerprint: Checksum
    encoding: GateSummary
    overlap: OverlapGraphics
    fidelity: Probability
    maximum_fidelity_error: Annotated[float, Field(ge=0, le=1e-12)]


def encoding_circuit(feature_map: FeatureMap, angles: ArrayLike) -> "QuantumCircuit":
    from qiskit import QuantumCircuit

    (scaled,) = feature_map.scaled_angles(np.asarray(angles, dtype=np.float64)[None, ...])
    circuit = QuantumCircuit(feature_map.width)
    wires = range(feature_map.width)
    if feature_map.name == "angle":
        for wire in wires:
            circuit.ry(float(scaled[wire]), wire)
        return circuit

    for _ in range(2 if feature_map.name == "iqp" else 1):
        circuit.h(list(wires))
        for wire in wires:
            circuit.rz(float(scaled[wire]), wire)
        for left, right in feature_map.interaction_pairs:
            circuit.rzz(float(scaled[left] * scaled[right] / np.pi), left, right)
    return circuit


def _gate_counts(circuit: "QuantumCircuit") -> dict[str, object]:
    return {
        "depth": circuit.depth(),
        "gate_count": circuit.size(),
        "two_qubit_gate_count": sum(len(instruction.qubits) == 2 for instruction in circuit.data),
        "operations": dict(sorted(circuit.count_ops().items())),
    }


def export_circuit_pair(
    feature_map: FeatureMap, inputs: ArrayLike, output_dir: Path
) -> CircuitDiagnostics:
    import matplotlib.pyplot as plt
    from qiskit import transpile
    from qiskit.quantum_info import Statevector
    from qiskit.transpiler import CouplingMap

    x, y = np.asarray(inputs, dtype=np.float64)
    encoded = encoding_circuit(feature_map, x)
    overlap = encoded.compose(encoding_circuit(feature_map, y).inverse())
    compiled = transpile(
        overlap,
        basis_gates=list(BASIS_GATES),
        coupling_map=CouplingMap.from_line(feature_map.width, bidirectional=True),
        initial_layout=list(range(feature_map.width)),
        optimization_level=1,
        seed_transpiler=TRANSPILE_SEED,
    )
    states = feature_map.states([x, y])
    expected = float(fidelity(states[:1], states[1:])[0, 0])
    raw_probability = float(Statevector.from_instruction(overlap).probabilities()[0])
    compiled_probability = float(Statevector.from_instruction(compiled).probabilities()[0])
    np.testing.assert_allclose(
        [raw_probability, compiled_probability], expected, rtol=0, atol=1e-12
    )

    files = {}
    for label, circuit in (("raw", overlap), ("transpiled", compiled)):
        filename = f"{feature_map.name}-{label}.svg"
        figure = circuit.draw(output="mpl", fold=26, scale=0.82)
        try:
            figure.savefig(output_dir / filename, bbox_inches="tight", metadata={"Date": None})
        finally:
            plt.close(figure)
        files[label] = {"svg": filename, **_gate_counts(circuit)}
    return CircuitDiagnostics.model_validate(
        {
            "width": feature_map.width,
            "bandwidth": feature_map.bandwidth,
            "map_fingerprint": feature_map.fingerprint,
            "encoding": _gate_counts(encoded),
            "overlap": files,
            "fidelity": expected,
            "maximum_fidelity_error": max(
                abs(raw_probability - expected), abs(compiled_probability - expected)
            ),
        }
    )
