import type { components, paths } from "./types/api";

type Gets = { [P in keyof paths]: paths[P] extends { get: { responses: { 200: unknown } } } ? P : never }[keyof paths];
export type ReadResponse<P extends Gets> =
  paths[P]["get"]["responses"][200]["content"]["application/json"];
export type ScoreRequest =
  paths["/api/score"]["post"]["requestBody"]["content"]["application/json"];
export type ScoreResponse =
  paths["/api/score"]["post"]["responses"][200]["content"]["application/json"];
type Schemas = components["schemas"];
export type ScoredItem = Schemas["ScoredItem"];
export type ChatItem = Schemas["ChatItem"];
export type Verdict = Schemas["Verdict"];
export type BatchSummary = Schemas["SummaryResponse"];
export type ChatMessage = Schemas["ChatMessage"];
export type ChatReply = Schemas["ChatResponse"];
export type Note = Schemas["Note"];
export type RunEvidence = ReadResponse<"/api/runs/{id}/evidence">;
export type PublishedRun = ReadResponse<"/api/runs/{id}">;

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly requestId?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function request<T>(path: string, init?: RequestInit, timeout = 6000): Promise<T> {
  try {
    const response = await fetch(path, { ...init, signal: AbortSignal.timeout(timeout) });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new ApiError(
        detail.message ?? "The service did not return the requested data.",
        detail.code ?? "request_failed",
        detail.request_id ?? response.headers.get("x-request-id") ?? undefined,
      );
    }
    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("Could not reach the API. Check that the backend is running.", "unavailable");
  }
}

export function readApi<P extends Gets>(path: P) {
  return request<ReadResponse<P>>(path);
}

export function readEvidence(id: string) {
  return request<RunEvidence>(`/api/runs/${encodeURIComponent(id)}/evidence`);
}

export function readActiveRun() {
  return request<PublishedRun>("/api/runs/active");
}

export function score(payload: ScoreRequest) {
  return request<ScoreResponse>("/api/score", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
}

/** Language model calls can take much longer than scoring. */
const assistantTimeout = 90_000;

function ask<T>(path: string, payload: unknown, timeout = assistantTimeout) {
  return request<T>(`/api/assistant/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }, timeout);
}

export const identifyFile = (columns: string[]) => ask<Schemas["IdentifyResponse"]>("identify", { columns });
export const explainIeee = (payload: Schemas["IeeeExplainRequest"]) =>
  ask<Schemas["Explanation"]>("explain-ieee", payload);
export const scoreIeee = (rows: Record<string, string>[]) =>
  request<Schemas["IeeeResponse"]>("/api/ieee/score", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows }),
  }, 30_000);
export const scoreUlb = (rows: Record<string, string>[]) =>
  request<Schemas["IeeeResponse"]>("/api/ulb/score", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows }),
  }, 30_000);
export const readAssistant = () => readApi("/api/assistant/status");
export const requestVerdicts = (items: ScoredItem[]) =>
  ask<Schemas["VerdictResponse"]>("verdicts", { items }).then((response) => response.verdicts);
export const requestSummary = (items: ScoredItem[]) => ask<BatchSummary>("summary", { items });
export const sendChat = (payload: Schemas["ChatRequest"]) => ask<ChatReply>("chat", payload);
export const saveNote = (analyst_id: string, text: string) => ask<Schemas["Accepted"]>("notes", { analyst_id, text }, 15_000);
export const findNotes = (analyst_id: string, query = "") =>
  ask<Schemas["NoteList"]>("notes/search", { analyst_id, query }, 15_000).then((response) => response.notes);
export const deleteNote = (analyst_id: string, id: string) => ask<Schemas["Accepted"]>("notes/delete", { analyst_id, id }, 15_000);
