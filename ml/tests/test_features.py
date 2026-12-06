import numpy as np
import pytest
from needlecast_ml.features.reduction import FrozenTransform, fit_reducer
from needlecast_ml.features.scaling import fit_angle_scaler


def test_angle_bounds_clip_held_out_values_and_map_constants_to_zero():
    scaler = fit_angle_scaler([[0, 9], [4, 9]])
    held_out = [[-1, 8], [2, 9], [5, 10]]
    np.testing.assert_array_equal(scaler.transform(held_out), [[0, 0], [np.pi / 2, 0], [np.pi, 0]])
    assert scaler.clipping_rates(held_out) == [2 / 3, 2 / 3]
    with pytest.raises(ValueError, match="Feature dimensions"):
        scaler.transform([[1]])


@pytest.mark.parametrize("method", ("pca", "mutual_information", "autoencoder"))
def test_fitted_reducer_round_trips_without_reordering_features(method):
    rng = np.random.default_rng(13)
    train = rng.normal(size=(240, 3))
    labels = (train[:, 1] > 0).astype(np.uint8)
    features = ("amount", "v1", "v2")
    fitted = fit_reducer(train, labels, features, method=method, width=2, qubit_cap=2, seed=21)
    reloaded = FrozenTransform.model_validate_json(fitted.model_dump_json())
    held_out = train[:8] * 4
    angles = reloaded.transform(held_out, features)
    np.testing.assert_array_equal(fitted.transform(held_out, features), angles)
    assert np.all((0 <= angles) & (angles <= np.pi))
    assert reloaded.schema_id == fitted.schema_id
    assert len(reloaded.qubit_map) == 2
    with pytest.raises(ValueError, match="order differ"):
        reloaded.transform(held_out, features[::-1])
    with pytest.raises(ValueError, match="qubit cap"):
        fit_reducer(train, labels, features, method=method, width=3, qubit_cap=2, seed=21)
