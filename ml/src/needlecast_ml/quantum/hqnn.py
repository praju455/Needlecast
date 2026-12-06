"""Train matched Torch models with a PennyLane circuit or classical hidden layer."""

from collections.abc import Iterator
from copy import deepcopy
from dataclasses import dataclass
from time import perf_counter

import numpy as np
import pennylane as qml
import torch
from numpy.typing import NDArray
from sklearn.metrics import average_precision_score
from torch import Tensor, nn
from torch.nn import functional as F

from needlecast_ml.quantum.hqnn_report import Architecture, Epoch, GradientSummary, LossName

WIRES = 4
LAYERS = 2
BATCH_SIZE = 128
EVAL_BATCH_SIZE = 1024
MAX_EPOCHS = 12
PATIENCE = 3
LEARNING_RATE = 0.01
FOCAL_GAMMA = 2.0
SIMULATOR = "default.qubit"


def _parameter_gradient(parameter: Tensor) -> Tensor:
    gradient = parameter.grad
    if gradient is None:
        raise ValueError("A trainable parameter is disconnected from the neural loss.")
    return gradient.detach()


def _quantum_layer() -> nn.Module:
    device = qml.device(SIMULATOR, wires=WIRES)

    @qml.qnode(device, interface="torch", diff_method="backprop")
    def circuit(inputs, weights):
        qml.AngleEmbedding(inputs * torch.pi, wires=range(WIRES), rotation="Y")
        for layer in range(LAYERS):
            for wire in range(WIRES):
                qml.RX(weights[layer, wire, 0], wires=wire)
                qml.RY(weights[layer, wire, 1], wires=wire)
            for wire in range(WIRES):
                qml.CNOT(wires=(wire, (wire + 1) % WIRES))
        return [qml.expval(qml.Z(wire)) for wire in range(WIRES)]

    def initialize(weights: Tensor) -> Tensor:
        return nn.init.uniform_(weights, a=-0.1, b=0.1)

    return qml.qnn.TorchLayer(circuit, {"weights": (LAYERS, WIRES, 2)}, init_method=initialize)


class MatchedNeuralNetwork(nn.Module):
    def __init__(self, input_width: int, architecture: Architecture) -> None:
        super().__init__()
        self.architecture = architecture
        self.encoder = nn.Linear(input_width, WIRES)
        self.head = nn.Linear(WIRES, 1)
        self.body = (
            _quantum_layer() if architecture == "hqnn" else nn.Linear(WIRES, WIRES, bias=False)
        )

    def forward(self, inputs: Tensor) -> Tensor:
        encoded = torch.tanh(self.encoder(inputs))
        hidden = self.body(encoded)
        if self.architecture == "mlp":
            hidden = torch.tanh(hidden)
        return self.head(hidden).squeeze(-1)

    def layer_gradients(self) -> Iterator[tuple[str, Tensor]]:
        for name, module in (("encoder", self.encoder), ("head", self.head)):
            yield name, torch.cat([_parameter_gradient(p).flatten() for p in module.parameters()])
        for parameter in self.body.parameters():
            gradient = _parameter_gradient(parameter)
            if self.architecture == "hqnn":
                for index, layer in enumerate(gradient):
                    yield f"quantum_{index + 1}", layer.flatten()
            else:
                yield "classical_hidden", gradient.flatten()

    @torch.no_grad()
    def scores(self, inputs: Tensor) -> NDArray[np.float64]:
        self.eval()
        scores = torch.cat([torch.sigmoid(self(batch)) for batch in inputs.split(EVAL_BATCH_SIZE)])
        return scores.cpu().numpy().astype(np.float64)


@dataclass
class _GradientMoments:
    mean: NDArray[np.float64]
    squared_deviations: NDArray[np.float64]
    updates: int = 0
    norm_sum: float = 0.0

    def add(self, gradient: NDArray[np.float64]) -> None:
        if not np.isfinite(gradient).all():
            raise ValueError("A neural training step produced nonfinite gradients.")
        self.updates += 1
        centered = gradient - self.mean
        self.mean += centered / self.updates
        self.squared_deviations += centered * (gradient - self.mean)
        self.norm_sum += float(np.linalg.norm(gradient))

    def summary(self) -> GradientSummary:
        return GradientSummary(
            parameter_count=len(self.mean),
            update_count=self.updates,
            mean_parameter_variance=float(np.mean(self.squared_deviations / self.updates)),
            mean_l2_norm=self.norm_sum / self.updates,
        )


@dataclass
class TrainingResult:
    model: MatchedNeuralNetwork
    best_epoch: int
    history: list[Epoch]
    gradients: dict[str, GradientSummary]
    training_seconds: float


def _loss(logits: Tensor, labels: Tensor, weight: Tensor, name: LossName) -> Tensor:
    terms = F.binary_cross_entropy_with_logits(logits, labels, pos_weight=weight, reduction="none")
    if name == "weighted_focal":
        correct_probability = torch.sigmoid(torch.where(labels == 1, logits, -logits))
        terms = terms * (1 - correct_probability).pow(FOCAL_GAMMA)
    return terms.mean()


def fit_hqnn(
    train: Tensor,
    labels: Tensor,
    validation: Tensor,
    validation_labels: NDArray[np.uint8],
    *,
    architecture: Architecture,
    loss: LossName,
    seed: int,
) -> TrainingResult:
    """Fit one condition and retain the first checkpoint with best validation AP."""
    torch.manual_seed(seed)
    rng = torch.Generator().manual_seed(seed)
    model = MatchedNeuralNetwork(train.shape[1], architecture)
    optimizer = torch.optim.Adam(model.parameters(), lr=LEARNING_RATE)
    weight = (len(labels) - labels.sum()) / labels.sum()
    histories: list[Epoch] = []
    moments: dict[str, _GradientMoments] = {}
    best_state, best_ap, best_epoch = deepcopy(model.state_dict()), -1.0, 0
    start = perf_counter()
    for epoch in range(1, MAX_EPOCHS + 1):
        model.train()
        order = torch.randperm(len(train), generator=rng)
        epoch_loss = 0.0
        for indices in order.split(BATCH_SIZE):
            optimizer.zero_grad(set_to_none=True)
            objective = _loss(model(train[indices]), labels[indices], weight, loss)
            if not torch.isfinite(objective):
                raise ValueError("Neural training produced a nonfinite loss.")
            objective.backward()
            for name, gradient in model.layer_gradients():
                values = gradient.cpu().numpy().astype(np.float64)
                if name not in moments:
                    moments[name] = _GradientMoments(np.zeros_like(values), np.zeros_like(values))
                moments[name].add(values)
            optimizer.step()
            epoch_loss += float(objective.detach()) * len(indices)

        ap = float(average_precision_score(validation_labels, model.scores(validation)))
        histories.append(
            Epoch(
                epoch=epoch,
                mean_training_loss=epoch_loss / len(train),
                validation_average_precision=ap,
            )
        )
        if ap > best_ap:
            best_ap, best_epoch, best_state = ap, epoch, deepcopy(model.state_dict())
        if epoch - best_epoch >= PATIENCE:
            break
    model.load_state_dict(best_state)
    return TrainingResult(
        model,
        best_epoch,
        histories,
        {name: moment.summary() for name, moment in moments.items()},
        perf_counter() - start,
    )
