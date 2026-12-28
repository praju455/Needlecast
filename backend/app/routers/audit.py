"""Expose compliance runtime facts and the token-protected audit trail."""

from hmac import compare_digest
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Header, Query, Request
from pydantic import SecretStr

from backend.app.config import VERSION, ApiSettings
from backend.app.schemas.api import ReviewDecision
from backend.app.schemas.audit import (
    ComplianceStatus,
    LiveModel,
    PredictionList,
    Review,
    ReviewAction,
    ReviewList,
    ReviewRequest,
    Route,
)
from backend.app.services.audit import AuditTrail
from backend.app.services.clerk import ClerkVerifier
from backend.app.services.errors import ERROR_RESPONSES, ServiceError

router = APIRouter(tags=["Compliance"])
PROTECTED: dict[int | str, dict[str, Any]] = {n: ERROR_RESPONSES[n] for n in (401, 422, 503)}
Authorization = Annotated[str | None, Header()]
Limit = Annotated[int, Query(ge=1, le=200)]


def _matches(token: SecretStr | None, supplied: str) -> bool:
    expected = token.get_secret_value() if token else ""
    return bool(expected) and compare_digest(supplied.encode(), expected.encode())


def _authorized(
    request: Request, authorization: str | None, need: Literal["read", "write"]
) -> tuple[AuditTrail, str | None]:
    """Return the trail and, for a Clerk sign-in, the verified user ID."""
    settings: ApiSettings = request.app.state.settings
    trail: AuditTrail | None = request.app.state.audit
    clerk: ClerkVerifier | None = request.app.state.clerk
    configured = clerk is not None or any(
        token and token.get_secret_value()
        for token in (settings.audit_analyst_token, settings.audit_viewer_token)
    )
    if trail is None or not configured:
        raise ServiceError(503, "audit_unavailable", "The audit trail is not configured.")
    scheme, _, supplied = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not supplied:
        raise ServiceError(401, "authorization_required", "Sign in to use the audit trail.")
    user_id = None
    # With Clerk configured, shared tokens stop working so every action has a named user.
    if clerk is not None:
        user = clerk.verify(supplied)
        role, user_id = user.role, user.id
    elif _matches(settings.audit_analyst_token, supplied):
        role = "analyst"
    elif _matches(settings.audit_viewer_token, supplied):
        role = "viewer"
    else:
        raise ServiceError(401, "authorization_required", "Provide an authorized audit token.")
    if need == "write" and role != "analyst":
        raise ServiceError(403, "role_forbidden", "The viewer role cannot record reviews.")
    return trail, user_id


@router.get("/api/compliance/status")
def compliance_status(request: Request) -> ComplianceStatus:
    """Facts about this deployment. It never fails just because something is not configured."""
    settings: ApiSettings = request.app.state.settings
    trail: AuditTrail | None = request.app.state.audit
    live = None
    if request.app.state.bundles is not None:
        try:
            bundle = request.app.state.bundles.get()
        except ServiceError:
            pass
        else:
            live = LiveModel(
                run_id=bundle.reference.id,
                seed=bundle.config.seed,
                dataset_sha256=bundle.config.dataset_sha256,
                split_manifest_sha256=bundle.config.split_manifest_sha256,
                xgboost_sha256=bundle.config.xgboost_sha256,
                qsvm_sha256=bundle.config.qsvm_sha256,
                feature_map=bundle.quantum.feature_map.name,
                qubits=bundle.quantum.feature_map.width,
                quantum_routing_enabled=bundle.policy.band is not None,
                routing_band=None if bundle.policy.band is None else list(bundle.policy.band),
            )
    return ComplianceStatus(
        version=VERSION,
        database_configured=trail is not None,
        audit_tables_ready=trail is not None and trail.ready(),
        analyst_access_configured=bool(
            settings.audit_analyst_token and settings.audit_analyst_token.get_secret_value()
        ),
        viewer_access_configured=bool(
            settings.audit_viewer_token and settings.audit_viewer_token.get_secret_value()
        ),
        clerk_configured=request.app.state.clerk is not None,
        live_model=live,
        activations=[] if trail is None else trail.activations(),
    )


@router.get("/api/audit/predictions", responses=PROTECTED)
def audit_predictions(
    request: Request,
    authorization: Authorization = None,
    decision: ReviewDecision | None = None,
    route: Route | None = None,
    limit: Limit = 50,
) -> PredictionList:
    trail, _ = _authorized(request, authorization, "read")
    return trail.predictions(limit, decision, route)


@router.get("/api/audit/reviews", responses=PROTECTED)
def audit_reviews(
    request: Request,
    authorization: Authorization = None,
    action: ReviewAction | None = None,
    limit: Limit = 50,
) -> ReviewList:
    trail, _ = _authorized(request, authorization, "read")
    return trail.reviews(limit, action)


@router.post(
    "/api/audit/reviews",
    status_code=201,
    responses={n: ERROR_RESPONSES[n] for n in (401, 403, 422, 503)},
)
def record_review(
    payload: ReviewRequest, request: Request, authorization: Authorization = None
) -> Review:
    trail, user_id = _authorized(request, authorization, "write")
    return trail.add_review(payload, user_id)
