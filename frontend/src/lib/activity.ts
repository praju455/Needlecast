import { score, type ScoreRequest, type ScoreResponse } from "./api";
import { openCase } from "./cases";
import { createLocalList, isRecord } from "./local-store";

export type ScoringEvent = {
  at: string;
  recorded: boolean;
  route: ScoreResponse["route"] | "failed";
  review: boolean;
  fallback: string | null;
  modelMs: number | null;
  responseMs: number | null;
};

export const maxEvents = 1000;

const store = createLocalList<ScoringEvent>(
  "needlecast-activity-v1",
  (value): value is ScoringEvent =>
    isRecord(value) &&
    typeof value.at === "string" &&
    typeof value.recorded === "boolean" &&
    typeof value.route === "string" &&
    typeof value.review === "boolean",
);

export const useActivity = store.useItems;
export const readActivity = store.read;
export const clearActivity = () => store.write([]);

function append(event: ScoringEvent) {
  try {
    store.write([...store.read(), event].slice(-maxEvents));
  } catch {
    // Monitoring is best effort and must never interrupt scoring.
  }
}

function recordFailure() {
  append({
    at: new Date().toISOString(), recorded: false, route: "failed", review: false,
    fallback: null, modelMs: null, responseMs: null,
  });
}

/** Score through the API, measure the response time, and log any failed request. */
export async function timedScore(payload: ScoreRequest) {
  const start = performance.now();
  try {
    const result = await score(payload);
    return { result, responseMs: performance.now() - start };
  } catch (failure) {
    recordFailure();
    throw failure;
  }
}

/** Log a scored transaction and open a case for review. Returns a message if the case was not saved. */
export function recordScore(input: {
  transaction: Record<string, number>;
  result: ScoreResponse;
  origin: string;
  recorded?: boolean;
  responseMs?: number;
}): string {
  const { result, recorded = false } = input;
  append({
    at: new Date().toISOString(),
    recorded,
    route: result.route,
    review: result.decision === "review",
    fallback: result.fallback_reason ?? null,
    modelMs: result.stages.reduce((sum, stage) => sum + (stage.latency_ms ?? 0), 0),
    responseMs: input.responseMs ?? null,
  });
  if (result.decision !== "review") return "";
  try {
    openCase({ ...input, recorded });
    return "";
  } catch (failure) {
    return failure instanceof Error ? failure.message : "The case could not be saved.";
  }
}

export function percentile(values: number[], share: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];
}

export function summarizeActivity(events: ScoringEvent[]) {
  const scored = events.filter((event) => event.route !== "failed");
  const times = (key: "modelMs" | "responseMs") =>
    scored.map((event) => event[key]).filter((value): value is number => typeof value === "number");
  const share = (n: number) => (scored.length ? n / scored.length : 0);
  const flagged = scored.filter((event) => event.review).length;
  const quantum = scored.filter((event) => event.route === "quantum_rescored").length;
  const fallbacks = scored.filter((event) => event.route === "classical_fallback").length;
  const volume = [];
  for (let start = 0; start < scored.length; start += 10) {
    const group = scored.slice(start, start + 10);
    volume.push({
      label: `${start + 1}–${start + group.length}`,
      value: group.filter((event) => event.review).length,
    });
  }
  return {
    scored: scored.length,
    failed: events.length - scored.length,
    flagged, flaggedShare: share(flagged),
    quantum, quantumShare: share(quantum),
    fallbacks, fallbackShare: share(fallbacks),
    classicalOnly: scored.length - quantum - fallbacks,
    modelP50: percentile(times("modelMs"), 0.5),
    modelP95: percentile(times("modelMs"), 0.95),
    responseP50: percentile(times("responseMs"), 0.5),
    responseP95: percentile(times("responseMs"), 0.95),
    volume: volume.slice(-20),
  };
}
