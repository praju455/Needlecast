import numpy as np
import pytest
from needlecast_ml.quantum.feature_maps import make_feature_map
from needlecast_ml.quantum.kernels import fidelity, prepare_states, validate_training_kernel
from needlecast_ml.quantum.qsvm import QuantumSVM, fit_qsvm


@pytest.mark.parametrize("name", ("zz", "iqp"))
def test_two_qubit_states_match_explicit_gates(name):
    angles = np.array([0.2, 1.4])
    a, b = 0.5 * angles
    hadamard = np.array([[1, 1], [1, -1]]) / np.sqrt(2)
    rz_a = np.diag(np.exp(-0.5j * a * np.array([1, -1])))
    rz_b = np.diag(np.exp(-0.5j * b * np.array([1, -1])))
    zz = np.diag(np.exp(-0.5j * a * b / np.pi * np.array([1, -1, -1, 1])))
    h_pair = np.kron(hadamard, hadamard)
    diagonal = zz @ np.kron(rz_a, rz_b)
    expected = diagonal @ h_pair @ np.array([1, 0, 0, 0])
    if name == "iqp":
        expected = diagonal @ h_pair @ expected
    observed = make_feature_map(name, 2, 0.5).states([angles])[0]
    np.testing.assert_allclose(observed, expected, atol=1e-14, rtol=0)


def test_cache_keys_distinguish_schemas_reference_order_and_circuits(tmp_path):
    angles = np.array([[0, 0.2], [0.3, 0.4], [2.5, 2.6], [2.9, 3.0]])
    rows = [30, 20, 10, 40]
    feature_map = make_feature_map("angle", 2)
    states, key = prepare_states(
        feature_map,
        angles,
        schema_id="one",
        row_ids=rows,
        cache_dir=tmp_path,
    )
    cached, cached_key = prepare_states(
        feature_map,
        angles,
        schema_id="one",
        row_ids=rows,
        cache_dir=tmp_path,
    )
    assert key == cached_key
    np.testing.assert_array_equal(states, cached)
    for other_map, schema, ids in (
        (feature_map, "two", rows),
        (feature_map, "one", rows[::-1]),
        (make_feature_map("iqp", 2), "one", rows),
        (make_feature_map("angle", 2, 0.5), "one", rows),
    ):
        _, other = prepare_states(other_map, angles, schema_id=schema, row_ids=ids)
        assert other != key
    kernel = fidelity(states, states)
    validate_training_kernel(kernel)
    kernel[0, 0] = 0.5
    with pytest.raises(ValueError, match="unit diagonal"):
        validate_training_kernel(kernel)


@pytest.mark.parametrize("labels", ([0, 0, 1, 1], None))
def test_qsvm_reloads_support_ids_and_preserves_query_scores(tmp_path, labels):
    angles = np.array([[0, 0.2], [0.3, 0.4], [2.5, 2.6], [2.9, 3.0]])
    feature_map = make_feature_map("iqp", 2)
    states = feature_map.states(angles)
    rows = np.array([30, 20, 10, 40])
    model = fit_qsvm(
        fidelity(states, states), states, rows, feature_map, "test-schema", labels=labels
    )
    path = tmp_path / "model.npz"
    model.save(path)
    restored = QuantumSVM.load(path)
    np.testing.assert_array_equal(restored.support_row_ids, model.support_row_ids)
    np.testing.assert_allclose(
        restored.score(angles, schema_id="test-schema", batch_size=1),
        model.score(angles, schema_id="test-schema"),
        rtol=0,
        atol=1e-14,
    )
    with pytest.raises(ValueError, match="fitted transform schema"):
        restored.score(angles, schema_id="reordered-features")
