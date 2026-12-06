"""Train reducers and serialize portable, ordered transforms for the quantum inputs."""

import hashlib
from typing import Annotated, Literal, Self

import numpy as np
from numpy.typing import ArrayLike, NDArray
from pydantic import Field, model_validator
from sklearn.decomposition import PCA
from sklearn.feature_selection import mutual_info_classif
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

from needlecast_ml.evaluation.artifacts import Record
from needlecast_ml.features.scaling import AngleScaler, feature_matrix, fit_angle_scaler

ReducerName = Literal["pca", "mutual_information", "autoencoder"]


class PcaState(Record):
    method: Literal["pca"] = "pca"
    center: list[float]
    weights: list[list[float]]
    explained_variance_ratio: list[float]


class MutualInformationState(Record):
    method: Literal["mutual_information"] = "mutual_information"
    indices: list[int]
    relevance: list[float]


class AutoencoderState(Record):
    method: Literal["autoencoder"] = "autoencoder"
    weights: list[list[float]]
    bias: list[float]
    epochs: int


ReducerState = Annotated[
    PcaState | MutualInformationState | AutoencoderState, Field(discriminator="method")
]


class FrozenTransform(Record):
    schema_version: Literal[1] = 1
    input_features: list[str]
    qubit_cap: Annotated[int, Field(ge=1, le=12)]
    seed: int
    mean: list[float]
    scale: list[float]
    reducer: ReducerState
    angle_scaler: AngleScaler

    @property
    def width(self) -> int:
        return len(self.angle_scaler.minimum)

    @property
    def schema_id(self) -> str:
        return hashlib.sha256(self.model_dump_json().encode()).hexdigest()

    @property
    def qubit_map(self) -> list[str]:
        if isinstance(self.reducer, MutualInformationState):
            return [self.input_features[index] for index in self.reducer.indices]
        prefix = "pc" if isinstance(self.reducer, PcaState) else "latent"
        return [f"{prefix}_{index + 1}" for index in range(self.width)]

    @model_validator(mode="after")
    def validate_dimensions(self) -> Self:
        columns = len(self.input_features)
        if not 0 < self.width <= min(columns, self.qubit_cap):
            raise ValueError("Reduced width must fit the input and configured qubit cap.")
        if len(set(self.input_features)) != columns or not all(self.input_features):
            raise ValueError("Input feature names must be nonempty and unique.")
        if len(self.mean) != columns or len(self.scale) != columns or min(self.scale) <= 0:
            raise ValueError("Standardization state does not match the input feature schema.")
        state = self.reducer
        if isinstance(state, MutualInformationState):
            if (
                len(state.indices) != self.width
                or len(set(state.indices)) != self.width
                or any(not 0 <= index < columns for index in state.indices)
                or len(state.relevance) != self.width
            ):
                raise ValueError("Mutual-information selection does not match the fitted width.")
        elif isinstance(state, PcaState):
            if (
                len(state.center) != columns
                or len(state.explained_variance_ratio) != self.width
                or feature_matrix(state.weights, self.width).shape[0] != columns
            ):
                raise ValueError("PCA state does not match the fitted dimensions.")
        elif (
            len(state.bias) != self.width
            or feature_matrix(state.weights, self.width).shape[0] != columns
        ):
            raise ValueError("Autoencoder state does not match the fitted dimensions.")
        return self

    def reduce(self, values: ArrayLike, feature_names: tuple[str, ...]) -> NDArray[np.float64]:
        if tuple(self.input_features) != feature_names:
            raise ValueError("Input feature names or order differ from the fitted schema.")
        standardized = (feature_matrix(values, len(feature_names)) - self.mean) / self.scale
        return _reduce(standardized, self.reducer)

    def transform(self, values: ArrayLike, feature_names: tuple[str, ...]) -> NDArray[np.float64]:
        return self.angle_scaler.transform(self.reduce(values, feature_names))


def _reduce(values: NDArray[np.float64], state: ReducerState) -> NDArray[np.float64]:
    if isinstance(state, MutualInformationState):
        return values[:, state.indices]
    if isinstance(state, PcaState):
        return (values - state.center) @ np.asarray(state.weights)
    return np.tanh(values @ np.asarray(state.weights) + state.bias)


def fit_reducer(
    train_values: ArrayLike,
    train_labels: ArrayLike,
    feature_names: tuple[str, ...],
    *,
    method: ReducerName,
    width: int,
    qubit_cap: int,
    seed: int,
) -> FrozenTransform:
    train = feature_matrix(train_values, len(feature_names))
    if not 1 <= width <= min(qubit_cap, *train.shape) or not 1 <= qubit_cap <= 12:
        raise ValueError("Reducer width must fit the train matrix and the 1–12 qubit cap.")
    standardizer = StandardScaler().fit(train)
    standardized = standardizer.transform(train)
    state: ReducerState
    if method == "pca":
        pca = PCA(n_components=width, svd_solver="full").fit(standardized)
        state = PcaState(
            center=pca.mean_.tolist(),
            weights=pca.components_.T.tolist(),
            explained_variance_ratio=np.nan_to_num(pca.explained_variance_ratio_).tolist(),
        )
    elif method == "mutual_information":
        labels = np.asarray(train_labels)
        if labels.shape != (len(train),) or set(labels.tolist()) != {0, 1}:
            raise ValueError("Mutual information requires aligned binary training labels.")
        relevance = mutual_info_classif(standardized, labels, random_state=seed)
        selected = np.argsort(-relevance, kind="stable")[:width]
        state = MutualInformationState(
            indices=selected.tolist(), relevance=relevance[selected].tolist()
        )
    elif method == "autoencoder":
        encoder = MLPRegressor(
            hidden_layer_sizes=(width,),
            activation="tanh",
            solver="adam",
            max_iter=300,
            learning_rate_init=0.003,
            tol=0.0005,
            random_state=seed,
        ).fit(standardized, standardized)
        state = AutoencoderState(
            weights=encoder.coefs_[0].tolist(),
            bias=encoder.intercepts_[0].tolist(),
            epochs=int(encoder.n_iter_),
        )
    else:
        raise ValueError(f"Unknown reducer: {method}")
    return FrozenTransform(
        input_features=list(feature_names),
        qubit_cap=qubit_cap,
        seed=seed,
        mean=standardizer.mean_.tolist(),
        scale=standardizer.scale_.tolist(),
        reducer=state,
        angle_scaler=fit_angle_scaler(_reduce(standardized, state)),
    )
