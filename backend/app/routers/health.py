"""Expose the M00 health and version endpoint."""

from fastapi import APIRouter, Request

from backend.app.config import VERSION
from backend.app.schemas.api import Health
from backend.app.services.errors import ERROR_RESPONSES
from backend.app.services.model_bundles import ModelBundles

router = APIRouter(tags=["Health"])


@router.get("/health", responses={503: ERROR_RESPONSES[503]})
def health(request: Request) -> Health:
    bundles: ModelBundles | None = request.app.state.bundles
    if bundles is not None:
        bundles.get()
        return Health(version=VERSION, mode="live", disclaimer=None)
    return Health(version=VERSION)
