"""Expose the versioned transaction-scoring contract."""

from fastapi import APIRouter, Request

from backend.app.deps import ScoringDep
from backend.app.schemas.api import ScoreRequest, ScoreResponse
from backend.app.services.errors import ERROR_RESPONSES

router = APIRouter(tags=["Scoring"])


@router.post("/api/score", responses={n: ERROR_RESPONSES[n] for n in (422, 503)})
def score(payload: ScoreRequest, request: Request, scorer: ScoringDep) -> ScoreResponse:
    result = scorer.score(payload, request.state.request_id)
    request.state.score_audit = {
        "mode": result.mode,
        "bundle_id": result.bundle_id,
        "policy_id": result.policy_id,
        "decision": result.decision,
        "scoring_route": result.route,
        "fallback_reason": result.fallback_reason,
    }
    return result
