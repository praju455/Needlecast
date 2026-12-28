"""Store prediction outputs and append-only analyst reviews."""

import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, TypeVar

from sqlalchemy import Table, func, select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import SQLAlchemyError

from backend.app.schemas.api import ScoreResponse
from backend.app.schemas.audit import (
    Activation,
    PredictionList,
    PredictionRecord,
    Review,
    ReviewList,
    ReviewRequest,
)
from backend.app.services.database import activation_events, predictions, reviews
from backend.app.services.errors import ServiceError

log = logging.getLogger("uvicorn.error").getChild("needlecast.audit")
T = TypeVar("T")


def route_reason(result: ScoreResponse) -> str:
    if result.route == "quantum_rescored":
        return "The XGBoost score fell inside the frozen routing band, so QSVM re-scored it."
    if result.route == "classical_fallback":
        why = "timed out" if result.fallback_reason == "quantum_timeout" else "was unavailable"
        return f"Eligible for QSVM, but the quantum stage {why}. The XGBoost policy was used."
    return "The XGBoost score fell outside the routing band, so QSVM was not called."


def _utc(row: Any) -> dict[str, Any]:
    values = dict(row)
    # SQLite returns naive timestamps. Every stored value is UTC.
    if values["occurred_at"].tzinfo is None:
        values["occurred_at"] = values["occurred_at"].replace(tzinfo=UTC)
    return values


class AuditTrail:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def _run(self, operation: Callable[[Connection], T]) -> T:
        try:
            with self.engine.begin() as conn:
                return operation(conn)
        except SQLAlchemyError as error:
            log.warning("Audit storage failed: %s", type(error).__name__)
            raise ServiceError(
                503, "audit_unavailable", "The audit trail is unavailable."
            ) from error

    def ready(self) -> bool:
        def probe(conn: Connection) -> bool:
            conn.execute(select(predictions.c.request_id).limit(1))
            conn.execute(select(reviews.c.id).limit(1))
            return True

        try:
            return self._run(probe)
        except ServiceError:
            return False

    def record_prediction(self, result: ScoreResponse) -> None:
        """Best effort. A storage problem is logged and never changes a score."""
        try:
            self._run(
                lambda conn: conn.execute(
                    predictions.insert().values(
                        request_id=result.request_id,
                        occurred_at=datetime.now(UTC),
                        mode=result.mode,
                        bundle_id=result.bundle_id,
                        policy_id=result.policy_id,
                        classical_score=result.classical.score,
                        quantum_score=result.quantum.score if result.quantum else None,
                        final_score=result.final_score,
                        threshold=result.threshold,
                        decision=result.decision,
                        route=result.route,
                        route_reason=route_reason(result),
                        fallback_reason=result.fallback_reason,
                    )
                )
            )
        except ServiceError:
            pass

    def add_review(self, review: ReviewRequest, user_id: str | None = None) -> Review:
        def insert(conn: Connection) -> Review:
            values = review.model_dump()
            stored = (
                conn.execute(
                    select(predictions).where(predictions.c.request_id == review.request_id)
                )
                .mappings()
                .one_or_none()
            )
            if stored is not None:
                values.update(
                    ai_decision=stored["decision"],
                    ai_score=stored["final_score"],
                    ai_route=stored["route"],
                    bundle_id=stored["bundle_id"],
                    policy_id=stored["policy_id"],
                )
            values.update(occurred_at=datetime.now(UTC), ai_verified=stored is not None)
            values["analyst_verified"] = user_id is not None
            if user_id is not None:
                values["analyst_id"] = user_id
            inserted = conn.execute(reviews.insert().values(**values))
            return Review(id=inserted.inserted_primary_key[0], **values)

        return self._run(insert)

    def _page(
        self, table: Table, limit: int, filters: dict[str, str | None]
    ) -> tuple[list[dict[str, Any]], int]:
        def read(conn: Connection) -> tuple[list[dict[str, Any]], int]:
            query, total = select(table), select(func.count()).select_from(table)
            for column, value in filters.items():
                if value is not None:
                    query = query.where(table.c[column] == value)
                    total = total.where(table.c[column] == value)
            query = query.order_by(table.c.occurred_at.desc()).limit(limit)
            return [_utc(row) for row in conn.execute(query).mappings()], conn.scalar(total) or 0

        return self._run(read)

    def predictions(self, limit: int, decision: str | None, route: str | None) -> PredictionList:
        rows, total = self._page(predictions, limit, {"decision": decision, "route": route})
        return PredictionList(items=[PredictionRecord(**row) for row in rows], total=total)

    def reviews(self, limit: int, action: str | None) -> ReviewList:
        rows, total = self._page(reviews, limit, {"action": action})
        return ReviewList(items=[Review(**row) for row in rows], total=total)

    def activations(self, limit: int = 20) -> list[Activation]:
        def read(conn: Connection) -> list[Activation]:
            query = select(activation_events).order_by(activation_events.c.id.desc()).limit(limit)
            return [
                Activation(**{k: v for k, v in _utc(row).items() if k != "id"})
                for row in conn.execute(query).mappings()
            ]

        try:
            return self._run(read)
        except ServiceError:
            return []
