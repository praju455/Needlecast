"""Read published run metadata by ID or by the active pointer."""

from fastapi import APIRouter, Request

from backend.app.schemas.api import PublishedRun
from backend.app.schemas.run_evidence import RunEvidence
from backend.app.services.errors import ERROR_RESPONSES, ServiceError
from backend.app.services.model_bundles import ModelBundles
from backend.app.services.run_evidence import published_metadata, summarize

router = APIRouter(tags=["Scoring"])


def _bundles(request: Request) -> ModelBundles:
    bundles: ModelBundles | None = request.app.state.bundles
    if bundles is None:
        raise ServiceError(503, "mode_unavailable", "Live scoring is not configured.")
    return bundles


@router.get("/api/runs/{id}", responses={n: ERROR_RESPONSES[n] for n in (404, 503)})
def published_run(id: str, request: Request) -> PublishedRun:
    return published_metadata(_bundles(request).get(None if id == "active" else id))


@router.get("/api/runs/{id}/evidence", responses={n: ERROR_RESPONSES[n] for n in (404, 503)})
def run_evidence(id: str, request: Request) -> RunEvidence:
    bundles = _bundles(request)
    return summarize(bundles.get(None if id == "active" else id), bundles.read_evidence_asset)
