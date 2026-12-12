"""Serve approved model bundles with bounded, isolated QSVM waits."""

from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore
from time import perf_counter

import numpy as np
from needlecast_ml.cascade.policy import decide
from needlecast_ml.features.experiment import FEATURE_NAMES
from needlecast_ml.quantum.kernels import fidelity
from xgboost import DMatrix

from backend.app.schemas.api import (
    Evidence,
    FallbackReason,
    FeatureContribution,
    ScoredModel,
    ScoreRequest,
    ScoreResponse,
    TraceStage,
)
from backend.app.services.errors import ServiceError
from backend.app.services.model_bundles import FEATURE_SCHEMA_ID, ModelBundles
from backend.app.services.scoring_service import StubScoringService


class QuantumWorkers:
    def __init__(self, count: int) -> None:
        self._pool = ThreadPoolExecutor(max_workers=count, thread_name_prefix="needlecast-qsvm")
        self._slots = BoundedSemaphore(count)

    def score(self, operation: Callable[[], float], seconds: float) -> float | None:
        deadline = perf_counter() + seconds
        if not self._slots.acquire(blocking=False):
            return None
        try:
            task = self._pool.submit(operation)
        except RuntimeError:
            self._slots.release()
            return None
        task.add_done_callback(lambda _: self._slots.release())
        try:
            return task.result(timeout=max(deadline - perf_counter(), 0))
        except TimeoutError:
            task.cancel()
            raise
        except Exception:
            # An optional quantum-stage failure must preserve the validated classical decision.
            return None

    def close(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)


class LiveScoringService:
    def __init__(self, bundles: ModelBundles, workers: QuantumWorkers) -> None:
        self.bundles = bundles
        self.workers = workers
        self.stub = StubScoringService()

    def score(self, payload: ScoreRequest, request_id: str) -> ScoreResponse:
        if payload.mode == "stub":
            return self.stub.score(payload, request_id)
        if payload.feature_schema_id != FEATURE_SCHEMA_ID:
            raise ServiceError(422, "feature_schema_unknown", "Use the ulb-v1 feature schema.")
        if payload.transaction.keys() != set(FEATURE_NAMES) or payload.transaction["Amount"] < 0:
            raise ServiceError(
                422, "feature_values_invalid", "Supply V1 through V28 and a nonnegative Amount."
            )

        bundle = self.bundles.get()
        inputs = np.array([[payload.transaction[name] for name in FEATURE_NAMES]], dtype=np.float64)
        if not np.isfinite(inputs).all() or np.abs(inputs).max() > np.finfo(np.float32).max:
            raise ServiceError(
                422,
                "feature_values_invalid",
                "Supply finite features within the model's numeric range.",
            )
        start = perf_counter()
        raw = float(bundle.classical.predict_proba(inputs)[0, 1])
        score = float(bundle.config.calibration.scores([[raw]])[0])
        classical_ms = (perf_counter() - start) * 1000
        quantum: float | None = None
        quantum_ms: float | None = None
        similarities: list[float] = []

        def quantum_with_evidence() -> float:
            result = bundle.quantum_score(inputs)
            if payload.explain:
                angles = bundle.config.transform.transform(inputs, FEATURE_NAMES)
                state = bundle.quantum.feature_map.states(angles)
                nearest = np.sort(fidelity(state, bundle.quantum.support_states)[0])[-3:][::-1]
                similarities.extend(nearest.tolist())
            return result

        def secondary() -> float | None:
            nonlocal quantum, quantum_ms
            begin = perf_counter()
            try:
                quantum = self.workers.score(quantum_with_evidence, bundle.config.deadline_seconds)
                return quantum
            finally:
                quantum_ms = (perf_counter() - begin) * 1000

        decision = decide(
            bundle.policy,
            score,
            raw,
            bundle.config.combiner,
            secondary,
            deadline_seconds=bundle.config.deadline_seconds,
        )
        used_quantum = decision.route == "quantum"
        classical_threshold = bundle.policy.classical_threshold
        fallback: FallbackReason | None = None
        if decision.fallback_reason is not None:
            fallback = (
                "quantum_timeout"
                if decision.fallback_reason == "timeout"
                else "quantum_unavailable"
            )
        contributions: list[FeatureContribution] = []
        if payload.explain:
            shap = bundle.classical.get_booster().predict(
                DMatrix(inputs, nthread=1), pred_contribs=True
            )[0, :-1]
            strongest = np.argsort(-np.abs(shap), kind="stable")[:6]
            contributions = [
                FeatureContribution(
                    feature=FEATURE_NAMES[index], margin_contribution=float(shap[index])
                )
                for index in strongest
            ]
        return ScoreResponse(
            mode="live",
            disclaimer=None,
            request_id=request_id,
            bundle_id=bundle.reference.id,
            policy_id=bundle.policy_id,
            classical=ScoredModel(
                model_id=bundle.config.xgboost_sha256, score=score, elapsed_ms=classical_ms
            ),
            quantum=ScoredModel(
                model_id=bundle.config.qsvm_sha256, score=quantum, elapsed_ms=quantum_ms
            )
            if used_quantum and quantum is not None
            else None,
            final_score=decision.score,
            threshold=bundle.policy.combined_threshold if used_quantum else classical_threshold,
            decision="review" if decision.review else "clear",
            classical_decision="review"
            if classical_threshold is not None and score >= classical_threshold
            else "clear",
            route="quantum_rescored"
            if used_quantum
            else "classical_fallback"
            if fallback
            else "classical_only",
            fallback_reason=fallback,
            evidence=Evidence(
                classical=["XGBoost with a fitted sigmoid calibrator."],
                quantum=[
                    f"Transform {bundle.config.transform.schema_id}",
                    f"{bundle.quantum.feature_map.width}-qubit {bundle.quantum.feature_map.name} fidelity map",
                ]
                if used_quantum
                else [],
                shap=contributions,
                support_similarities=similarities if used_quantum else [],
            ),
            stages=[
                TraceStage(
                    name="Classical screen",
                    invoked=True,
                    score=score,
                    latency_ms=classical_ms,
                    notes="Calibrated XGBoost score.",
                ),
                TraceStage(
                    name="Quantum re-score",
                    invoked=decision.route != "classical",
                    score=quantum if used_quantum else None,
                    latency_ms=quantum_ms,
                    notes=fallback
                    or (
                        "QSVM score." if used_quantum else "Bypassed by the frozen routing policy."
                    ),
                ),
                TraceStage(
                    name="Review policy",
                    invoked=True,
                    score=decision.score,
                    latency_ms=None,
                    notes="Frozen validation threshold for the selected route.",
                ),
            ],
        )
