import numpy as np
import pytest
from needlecast_ml.quantum.circuits import encoding_circuit
from needlecast_ml.quantum.diagnostics import diagnose_kernel
from needlecast_ml.quantum.feature_maps import make_feature_map
from needlecast_ml.quantum.kernels import fidelity


def test_centered_label_alignment_uses_only_off_diagonals_for_concentration():
    labels = np.array([0, 0, 1, 1])
    kernel = (labels[:, None] == labels).astype(np.float64)
    stats = diagnose_kernel(kernel, labels)
    assert stats.centered_label_alignment == pytest.approx(1)
    assert stats.off_diagonal_mean == pytest.approx(1 / 3)
    assert stats.off_diagonal_variance == pytest.approx(2 / 9)
    assert diagnose_kernel(np.ones_like(kernel), labels).centered_label_alignment == 0
    order = [1, 3, 2, 0]
    assert diagnose_kernel(kernel[np.ix_(order, order)], labels[order]) == stats
    with pytest.raises(ValueError, match="symmetric matrix"):
        diagnose_kernel(kernel[:3], labels)


@pytest.mark.parametrize("name", ("angle", "zz", "iqp"))
def test_qiskit_circuit_matches_numpy_overlap(name):
    quantum_info = pytest.importorskip("qiskit.quantum_info")
    feature_map = make_feature_map(name, 3, 0.5)
    x, y = [0.2, 0.8, 0.6], [1.1, 2.0, 0.3]
    circuit = encoding_circuit(feature_map, x).compose(encoding_circuit(feature_map, y).inverse())
    actual = quantum_info.Statevector.from_instruction(circuit).probabilities()[0]
    expected = fidelity(feature_map.states([x]), feature_map.states([y]))[0, 0]
    assert actual == pytest.approx(expected, abs=1e-12, rel=0)
