"""Expose grounded verdicts, batch summaries, analyst chat, and saved notes."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request

from backend.app.schemas.assistant import (
    Accepted,
    AssistantStatus,
    ChatRequest,
    ChatResponse,
    Explanation,
    IdentifyRequest,
    IdentifyResponse,
    IeeeExplainRequest,
    NoteDelete,
    NoteList,
    NoteRequest,
    NoteSearch,
    SummaryRequest,
    SummaryResponse,
    VerdictRequest,
    VerdictResponse,
)
from backend.app.services.assistant import Assistant
from backend.app.services.errors import ERROR_RESPONSES

router = APIRouter(prefix="/api/assistant", tags=["Assistant"])


def assistant(request: Request) -> Assistant:
    return request.app.state.assistant


AssistantDep = Annotated[Assistant, Depends(assistant)]
Responses = dict[int | str, dict[str, Any]]
INVALID: Responses = {422: ERROR_RESPONSES[422]}
UNAVAILABLE: Responses = {n: ERROR_RESPONSES[n] for n in (422, 503)}


@router.get("/status")
def status(service: AssistantDep) -> AssistantStatus:
    return service.status()


@router.post("/verdicts", responses=INVALID)
def verdicts(payload: VerdictRequest, service: AssistantDep) -> VerdictResponse:
    return VerdictResponse(verdicts=service.verdicts(payload.items))


@router.post("/identify", responses=INVALID)
def identify(payload: IdentifyRequest, service: AssistantDep) -> IdentifyResponse:
    return service.identify(payload.columns)


@router.post("/explain-ieee", responses=INVALID)
def explain_ieee(payload: IeeeExplainRequest, service: AssistantDep) -> Explanation:
    return service.explain_ieee(payload)


@router.post("/summary", responses=INVALID)
def summary(payload: SummaryRequest, service: AssistantDep) -> SummaryResponse:
    return service.summarize(payload.items)


@router.post("/chat", responses=UNAVAILABLE)
def chat(payload: ChatRequest, request: Request, service: AssistantDep) -> ChatResponse:
    return service.chat(payload, request.state.request_id)


@router.post("/notes", responses=UNAVAILABLE)
def add_note(payload: NoteRequest, service: AssistantDep) -> Accepted:
    service.notes.add(payload.analyst_id, payload.text)
    return Accepted()


@router.post("/notes/search", responses=UNAVAILABLE)
def search_notes(payload: NoteSearch, service: AssistantDep) -> NoteList:
    return NoteList(notes=service.notes.find(payload.analyst_id, payload.query))


@router.post("/notes/delete", responses={n: ERROR_RESPONSES[n] for n in (404, 422, 503)})
def delete_note(payload: NoteDelete, service: AssistantDep) -> Accepted:
    service.notes.delete(payload.analyst_id, payload.id)
    return Accepted()
