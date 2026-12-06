"""Expose experiment submission and status endpoints."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Header

from backend.app.deps import JobDep
from backend.app.schemas.api import Job, JobRequest
from backend.app.services.errors import ERROR_RESPONSES

router = APIRouter(tags=["Jobs"])


@router.post(
    "/api/jobs/run",
    status_code=202,
    responses={n: ERROR_RESPONSES[n] for n in (401, 409, 422, 503)},
)
def run_job(
    payload: JobRequest,
    store: JobDep,
    tasks: BackgroundTasks,
    key: Annotated[
        str | None, Header(alias="Idempotency-Key", min_length=1, max_length=128)
    ] = None,
    authorization: Annotated[str | None, Header(max_length=1024)] = None,
) -> Job:
    job, created = store.submit(payload, key, authorization)
    if created and job.mode == "stub":
        tasks.add_task(store.simulate, job.id, payload.preset)
    return job


@router.get("/api/jobs/{id}", responses={n: ERROR_RESPONSES[n] for n in (401, 404, 503)})
def read_job(
    id: str, store: JobDep, authorization: Annotated[str | None, Header(max_length=1024)] = None
) -> Job:
    return store.get(id, authorization)
