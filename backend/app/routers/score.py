"""Expose the versioned transaction-scoring contract."""

from fastapi import APIRouter, BackgroundTasks, Request

from backend.app.deps import ScoringDep
from backend.app.schemas.api import ScoreRequest, ScoreResponse
from backend.app.services.errors import ERROR_RESPONSES

router = APIRouter(tags=["Scoring"])


@router.post("/api/score", responses={n: ERROR_RESPONSES[n] for n in (422, 503)})
def score(
    payload: ScoreRequest, request: Request, scorer: ScoringDep, tasks: BackgroundTasks
) -> ScoreResponse:
    result = scorer.score(payload, request.state.request_id)
    request.state.score_audit = {
        "mode": result.mode,
        "bundle_id": result.bundle_id,
        "policy_id": result.policy_id,
        "decision": result.decision,
        "scoring_route": result.route,
        "fallback_reason": result.fallback_reason,
    }
    if request.app.state.audit is not None:
        # Runs after the response is sent, so logging cannot delay or fail a score.
        tasks.add_task(request.app.state.audit.record_prediction, result)
    return result
