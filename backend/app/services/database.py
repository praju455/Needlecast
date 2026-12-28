"""Persistent published run catalog and experiment queue."""

from dataclasses import dataclass
from typing import Literal

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    func,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import Engine, RowMapping

from backend.app.services.errors import ServiceError

metadata = MetaData()
runs = Table(
    "published_runs",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("report_path", Text, nullable=False),
    Column("report_sha256", String(64), nullable=False),
    Column("seed", Integer, nullable=False),
    Column("policy", String(16), nullable=False),
)
active = Table(
    "active_run",
    metadata,
    Column("slot", Integer, primary_key=True),
    Column("run_id", String(64), ForeignKey("published_runs.id"), nullable=False),
)
activation_events = Table(
    "model_activation_events",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("occurred_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("action", String(16), nullable=False),
    Column("previous_run_id", String(64), ForeignKey("published_runs.id")),
    Column("run_id", String(64), ForeignKey("published_runs.id"), nullable=False),
    Column("report_sha256", String(64), nullable=False),
)
jobs = Table(
    "experiment_jobs",
    metadata,
    Column("id", String(32), primary_key=True),
    Column("retry_key", String(128), unique=True),
    Column("request_json", Text, nullable=False),
    Column("status", String(16), nullable=False),
    Column("progress", Integer, nullable=False),
    Column("result_url", Text),
    Column("published_run_id", String(64), ForeignKey("published_runs.id")),
    Column("error_code", String(64)),
)

# Audit tables hold model outputs and analyst actions, never transaction feature values.
predictions = Table(
    "prediction_records",
    metadata,
    Column("request_id", String(64), primary_key=True),
    Column("occurred_at", DateTime(timezone=True), nullable=False, index=True),
    Column("mode", String(8), nullable=False),
    Column("bundle_id", String(64), nullable=False),
    Column("policy_id", String(64), nullable=False),
    Column("classical_score", Float, nullable=False),
    Column("quantum_score", Float),
    Column("final_score", Float, nullable=False),
    Column("threshold", Float),
    Column("decision", String(8), nullable=False),
    Column("route", String(24), nullable=False),
    Column("route_reason", String(200), nullable=False),
    Column("fallback_reason", String(32)),
)
reviews = Table(
    "case_reviews",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("occurred_at", DateTime(timezone=True), nullable=False, index=True),
    Column("request_id", String(64), nullable=False, index=True),
    Column("case_ref", String(60), nullable=False),
    Column("analyst_id", String(64), nullable=False),
    Column("analyst_verified", Boolean, nullable=False),
    Column("action", String(8), nullable=False),
    Column("comment", Text, nullable=False),
    Column("ai_decision", String(8), nullable=False),
    Column("ai_score", Float, nullable=False),
    Column("ai_route", String(24), nullable=False),
    Column("bundle_id", String(64), nullable=False),
    Column("policy_id", String(64), nullable=False),
    Column("ai_verified", Boolean, nullable=False),
)


@dataclass(frozen=True)
class RunReference:
    id: str
    report_path: str
    report_sha256: str
    seed: int
    policy: Literal["classical", "selected"]

    @classmethod
    def from_row(cls, row: RowMapping) -> "RunReference":
        return cls(row["id"], row["report_path"], row["report_sha256"], row["seed"], row["policy"])


class RunCatalog:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine

    def find(self, run_id: str | None = None) -> RunReference | None:
        query = select(runs)
        if run_id is None:
            query = query.join(active, active.c.run_id == runs.c.id).where(active.c.slot == 1)
        else:
            query = query.where(runs.c.id == run_id)
        with self.engine.connect() as conn:
            row = conn.execute(query).mappings().one_or_none()
            return RunReference.from_row(row) if row is not None else None

    def activate(
        self, reference: RunReference, *, action: Literal["activate", "rollback"] = "activate"
    ) -> None:
        with self.engine.begin() as conn:
            if conn.dialect.name == "postgresql":
                # Serialize pointer writers, including the first activation, while readers continue.
                conn.execute(text("LOCK TABLE active_run IN SHARE ROW EXCLUSIVE MODE"))
            conn.execute(
                insert(runs)
                .values(
                    id=reference.id,
                    report_path=reference.report_path,
                    report_sha256=reference.report_sha256,
                    seed=reference.seed,
                    policy=reference.policy,
                )
                .on_conflict_do_nothing(index_elements=[runs.c.id])
            )
            stored = conn.execute(select(runs).where(runs.c.id == reference.id)).mappings().one()
            if RunReference.from_row(stored) != reference:
                raise ServiceError(
                    409, "run_conflict", "This ID already belongs to a different publication."
                )
            previous = conn.scalar(select(active.c.run_id).where(active.c.slot == 1))
            activation = insert(active).values(slot=1, run_id=reference.id)
            conn.execute(
                activation.on_conflict_do_update(
                    index_elements=[active.c.slot],
                    set_={"run_id": activation.excluded.run_id},
                )
            )
            conn.execute(
                activation_events.insert().values(
                    action=action,
                    previous_run_id=previous,
                    run_id=reference.id,
                    report_sha256=reference.report_sha256,
                )
            )
