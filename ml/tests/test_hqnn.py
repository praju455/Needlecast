"""Check the matched architecture and variational gradient path on CPU."""

import pytest

pytest.importorskip("torch")
pytest.importorskip("pennylane")

import torch
from needlecast_ml.quantum.hqnn import MatchedNeuralNetwork, _loss


@pytest.mark.parametrize("loss", ["weighted_bce", "weighted_focal"])
def test_neural_models_share_budget_and_backpropagate(loss):
    inputs = torch.linspace(-0.95, 0.95, 32).reshape(4, 8)
    labels = torch.tensor([0.0, 1.0, 0.0, 0.0])
    torch.manual_seed(42)
    hqnn = MatchedNeuralNetwork(8, "hqnn")
    torch.manual_seed(42)
    mlp = MatchedNeuralNetwork(8, "mlp")
    for part in ("encoder", "head"):
        for name, value in getattr(hqnn, part).state_dict().items():
            torch.testing.assert_close(value, getattr(mlp, part).state_dict()[name])

    for model, layers in (
        (hqnn, {"encoder", "quantum_1", "quantum_2", "head"}),
        (mlp, {"encoder", "classical_hidden", "head"}),
    ):
        assert sum(p.numel() for p in model.parameters()) == 57
        _loss(model(inputs), labels, torch.tensor(3.0), loss).backward()
        gradients = dict(model.layer_gradients())
        assert set(gradients) == layers
        for gradient in gradients.values():
            assert torch.isfinite(gradient).all()
            assert torch.linalg.vector_norm(gradient) > 0
