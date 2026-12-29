"""Configure FastAPI with sample fixtures and optional live scoring."""

import json
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import create_engine
from starlette.exceptions import HTTPException

from backend.app.config import VERSION, ApiSettings
from backend.app.routers import (
    assistant,
    audit,
    auth,
    datasets,
    diagnostics,
    health,
    ieee,
    jobs,
    models,
    pipeline,
    runs,
    score,
)
from backend.app.schemas.api import Error
from backend.app.services.accounts import Accounts
from backend.app.services.artifact_store import LocalArtifactStore
from backend.app.services.assistant import Assistant
from backend.app.services.audit import AuditTrail
from backend.app.services.clerk import ClerkVerifier
from backend.app.services.database import RunCatalog
from backend.app.services.errors import ServiceError
from backend.app.services.ieee import ULB_MODEL_DIR, IeeeModel
from backend.app.services.job_service import InMemoryJobStore, PostgresJobStore
from backend.app.services.live_scoring import LiveScoringService, QuantumWorkers
from backend.app.services.memory import build_notes
from backend.app.services.model_bundles import ModelBundles
from backend.app.services.scoring_service import StubScoringService


def create_app(settings: ApiSettings | None = None) -> FastAPI:
    settings = settings or ApiSettings()
    engine = (
        create_engine(settings.database_url.get_secret_value(), pool_pre_ping=True)
        if settings.database_url
        else None
    )
    workers = QuantumWorkers(settings.quantum_workers) if engine is not None else None

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            if workers is not None:
                workers.close()
            if engine is not None:
                engine.dispose()

    service = FastAPI(
        title="Needlecast",
        version=VERSION,
        description="Needlecast scoring and experiment API.",
        lifespan=lifespan,
    )
    service.state.artifacts = LocalArtifactStore(settings.artifact_dir)
    service.state.settings = settings
    service.state.audit = AuditTrail(engine) if engine is not None else None
    service.state.accounts = (
        Accounts(engine) if engine is not None and settings.local_accounts else None
    )
    service.state.clerk = (
        ClerkVerifier(settings.clerk_issuer, settings.clerk_authorized_parties)
        if settings.clerk_issuer
        else None
    )
    if engine is not None and workers is not None:
        bundles = ModelBundles(settings.bundle_dir, RunCatalog(engine))
        service.state.bundles = bundles
        service.state.scorer = LiveScoringService(bundles, workers)
        service.state.jobs = PostgresJobStore(engine, settings.job_api_token)
    else:
        service.state.bundles = None
        service.state.scorer = StubScoringService()
        service.state.jobs = InMemoryJobStore()
    service.state.ieee = IeeeModel()
    service.state.ulb_upload = IeeeModel(ULB_MODEL_DIR)
    service.state.assistant = Assistant(settings, build_notes(settings), service.state.scorer)
    log = logging.getLogger("uvicorn.error").getChild("needlecast")
    log.setLevel(settings.log_level)
    if settings.allowed_origins:
        service.add_middleware(
            CORSMiddleware,
            allow_origins=settings.allowed_origins,
            allow_methods=["GET", "POST"],
            allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
            expose_headers=["X-Request-ID"],
        )

    @service.middleware("http")
    async def request_id(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request.state.request_id = uuid4().hex
        try:
            response = await call_next(request)
        except Exception:
            log.error(
                json.dumps({"event": "request_failed", "request_id": request.state.request_id})
            )
            response = error_response(
                request, 500, "internal_error", "The request could not be completed."
            )
        response.headers["X-Request-ID"] = request.state.request_id
        route = request.scope.get("route")
        log.info(
            json.dumps(
                {
                    "event": "response",
                    "request_id": request.state.request_id,
                    "method": request.method,
                    "route": getattr(route, "path", None),
                    "status": response.status_code,
                    **getattr(request.state, "score_audit", {}),
                }
            )
        )
        return response

    def error_response(request: Request, status: int, code: str, message: str) -> JSONResponse:
        payload = Error(code=code, message=message, request_id=request.state.request_id)
        return JSONResponse(status_code=status, content=payload.model_dump())

    @service.exception_handler(ServiceError)
    async def service_error(request: Request, error: ServiceError) -> JSONResponse:
        return error_response(request, error.status, error.code, error.message)

    @service.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, error: RequestValidationError) -> JSONResponse:
        return error_response(
            request, 422, "invalid_request", "Check the request schema and supplied values."
        )

    @service.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException) -> JSONResponse:
        return error_response(
            request, error.status_code, "http_error", "The requested operation is unavailable."
        )

    for module in (
        health,
        datasets,
        pipeline,
        models,
        diagnostics,
        score,
        ieee,
        jobs,
        runs,
        assistant,
        audit,
        auth,
    ):
        service.include_router(module.router)
    service.include_router(ieee.ulb_router)
    return service


app = create_app()
