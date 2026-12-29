"""Score IEEE-CIS rows. This model is separate from the ULB cascade."""

from fastapi import APIRouter, Request

from backend.app.schemas.ieee import IeeeRequest, IeeeResponse
from backend.app.services.errors import ERROR_RESPONSES

router = APIRouter(prefix="/api/ieee", tags=["IEEE-CIS"])


@router.post("/score", responses={n: ERROR_RESPONSES[n] for n in (422, 503)})
def score(payload: IeeeRequest, request: Request) -> IeeeResponse:
    return request.app.state.ieee.score(payload.rows)


ulb_router = APIRouter(prefix="/api/ulb", tags=["ULB upload"])


@ulb_router.post("/score", responses={n: ERROR_RESPONSES[n] for n in (422, 503)})
def score_ulb(payload: IeeeRequest, request: Request) -> IeeeResponse:
    """Score uploaded ULB rows with XGBoost alone. The live cascade is served by /api/score."""
    return request.app.state.ulb_upload.score(payload.rows)
