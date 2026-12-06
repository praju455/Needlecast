"""Queue authorized live presets and retain the in-memory sample adapter."""

from hmac import compare_digest
from threading import Lock
from typing import Literal, Protocol
from uuid import uuid4

from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.engine import Engine, RowMapping
from sqlalchemy.exc import SQLAlchemyError

from backend.app.schemas.api import Job, JobRequest
from backend.app.services.database import jobs
from backend.app.services.errors import ServiceError

LIVE_PRESETS = {"ulb-baselines", "ulb-quantum-diagnostics", "ulb-cascade"}


class JobStore(Protocol):
    def submit(
        self, request: JobRequest, key: str | None, authorization: str | None = None
    ) -> tuple[Job, bool]: ...
    def get(self, job_id: str, authorization: str | None = None) -> Job: ...
    def simulate(self, job_id: str, preset: str) -> None: ...


class InMemoryJobStore:
    def __init__(self) -> None:
        self._lock = Lock()
        self._jobs: dict[str, Job] = {}
        self._keys: dict[str, tuple[JobRequest, str]] = {}

    def submit(
        self, request: JobRequest, key: str | None, authorization: str | None = None
    ) -> tuple[Job, bool]:
        if request.mode != "stub":
            raise ServiceError(503, "mode_unavailable", "Live experiment jobs are not configured.")
        if (
            request.preset not in {"sample-comparison", "sample-diagnostics"}
            or request.dataset_id != "sample-ulb"
        ):
            raise ServiceError(
                422, "job_preset_invalid", "Use an available sample preset and dataset."
            )
        with self._lock:
            if key and key in self._keys:
                original, job_id = self._keys[key]
                if request != original:
                    raise ServiceError(
                        409, "idempotency_conflict", "Use a new key for a different request."
                    )
                return self._jobs[job_id], False
            job_id = uuid4().hex
            job = Job(id=job_id, status_url=f"/api/jobs/{job_id}")
            self._jobs[job_id] = job
            if key:
                self._keys[key] = (request, job_id)
            return job, True

    def get(self, job_id: str, authorization: str | None = None) -> Job:
        with self._lock:
            try:
                return self._jobs[job_id]
            except KeyError as error:
                raise ServiceError(404, "job_missing", "The sample job is unavailable.") from error

    def _update(
        self,
        job_id: str,
        status: Literal["running", "succeeded"],
        progress: int,
        result_url: str | None = None,
    ) -> None:
        with self._lock:
            self._jobs[job_id] = self._jobs[job_id].model_copy(
                update={
                    "status": status,
                    "progress": progress,
                    "result_url": result_url,
                    "published_run_id": "sample-bundle" if result_url else None,
                }
            )

    def simulate(self, job_id: str, preset: str) -> None:
        # The background task only selects existing fixtures and never runs training.
        self._update(job_id, "running", 50)
        result = (
            "/api/models/comparison" if preset == "sample-comparison" else "/api/diagnostics/kernel"
        )
        self._update(job_id, "succeeded", 100, result)


class PostgresJobStore(InMemoryJobStore):
    def __init__(self, engine: Engine, token: SecretStr | None) -> None:
        super().__init__()
        self.engine = engine
        self.token = token

    def _authorize(self, authorization: str | None) -> None:
        if self.token is None or not self.token.get_secret_value():
            raise ServiceError(503, "jobs_unavailable", "Live experiment jobs are unavailable.")
        scheme, _, supplied = (authorization or "").partition(" ")
        if scheme.lower() != "bearer" or not compare_digest(
            supplied.encode(), self.token.get_secret_value().encode()
        ):
            raise ServiceError(401, "authorization_required", "Provide an authorized job token.")

    @staticmethod
    def _job(row: RowMapping) -> Job:
        return Job(
            mode="live",
            disclaimer=None,
            id=row["id"],
            status=row["status"],
            progress=row["progress"],
            status_url=f"/api/jobs/{row['id']}",
            result_url=row["result_url"],
            published_run_id=row["published_run_id"],
            error_code=row["error_code"],
        )

    def submit(
        self, request: JobRequest, key: str | None, authorization: str | None = None
    ) -> tuple[Job, bool]:
        if request.mode == "stub":
            return super().submit(request, key, authorization)
        self._authorize(authorization)
        if request.preset not in LIVE_PRESETS or request.dataset_id != "ulb-2013-kaggle-v3":
            raise ServiceError(422, "job_preset_invalid", "Use an approved ULB experiment preset.")
        try:
            with self.engine.begin() as conn:
                row = (
                    conn.execute(
                        insert(jobs)
                        .values(
                            id=uuid4().hex,
                            retry_key=key,
                            request_json=request.model_dump_json(),
                            status="queued",
                            progress=0,
                        )
                        .on_conflict_do_nothing(index_elements=[jobs.c.retry_key])
                        .returning(jobs)
                    )
                    .mappings()
                    .one_or_none()
                )
                if row is not None:
                    return self._job(row), True
                previous = (
                    conn.execute(select(jobs).where(jobs.c.retry_key == key)).mappings().one()
                )
                if JobRequest.model_validate_json(previous["request_json"]) != request:
                    raise ServiceError(
                        409, "idempotency_conflict", "Use a new key for a different request."
                    )
                return self._job(previous), False
        except SQLAlchemyError as error:
            raise ServiceError(
                503, "jobs_unavailable", "The job catalog is unavailable."
            ) from error

    def get(self, job_id: str, authorization: str | None = None) -> Job:
        try:
            return super().get(job_id, authorization)
        except ServiceError:
            pass
        if len(job_id) != 32 or any(ch not in "0123456789abcdef" for ch in job_id):
            raise ServiceError(404, "job_missing", "The requested job is unavailable.")
        self._authorize(authorization)
        try:
            with self.engine.connect() as conn:
                row = conn.execute(select(jobs).where(jobs.c.id == job_id)).mappings().one_or_none()
        except SQLAlchemyError as error:
            raise ServiceError(
                503, "jobs_unavailable", "The job catalog is unavailable."
            ) from error
        if row is None:
            raise ServiceError(404, "job_missing", "The requested job is unavailable.")
        return self._job(row)
