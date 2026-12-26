import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { readAssistant, requestVerdicts, type BatchSummary, type ScoredItem, type Verdict } from "./api";
import { attachVerdicts } from "./cases";

export const actionLabels = {
  likely_fraud: "Likely fraud",
  needs_checks: "Needs more checks",
  likely_legitimate: "Likely legitimate",
} as const;

export const rulesReasons = {
  not_configured: "No language model is connected, so fixed rules wrote this.",
  unavailable: "The language model did not respond, so fixed rules wrote this.",
  rate_limited: "The language model limit was reached, so fixed rules wrote this.",
  failed_checks: "The AI text did not match the scores, so fixed rules wrote this.",
} as const;

/** Saved verdicts, by scoring request, to show when the API cannot be reached. */
export type SavedVerdicts = { verdicts: Record<string, Verdict>; summary: BatchSummary };

const chunk = 10;
/** Verdicts by scoring request, kept while the app is open so revisiting a page costs no extra calls. */
const known = new Map<string, Verdict>();

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** One transaction's verdict, updated when any part of the page receives it. */
export function useVerdict(item: ScoredItem) {
  const read = () => verdictFor(item);
  return useSyncExternalStore(subscribe, read, read);
}

export function verdictFor(item: ScoredItem) {
  return known.get(item.result.request_id);
}

export function rememberVerdicts(entries: [string, Verdict][]) {
  for (const [id, verdict] of entries) known.set(id, verdict);
  for (const listener of listeners) listener();
  try {
    attachVerdicts(new Map(entries));
  } catch {
    // The verdict still shows on screen when browser storage is full.
  }
}

export const useAssistant = () =>
  useSWR("assistant-status", readAssistant, { shouldRetryOnError: false, revalidateOnFocus: false });

/** Explain transactions in groups of ten. Starts on a full group, or at once when `complete`. */
export function useVerdicts(items: ScoredItem[], complete: boolean, saved?: SavedVerdicts) {
  const [, setVersion] = useState(0);
  const [error, setError] = useState("");
  const pending = items.filter((item) => !verdictFor(item));
  const group = !error && (complete || pending.length >= chunk) ? pending.slice(0, chunk) : [];
  const key = group.map((item) => item.result.request_id).join();

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    requestVerdicts(group)
      .then((verdicts) => {
        const ids = new Map(group.map((item) => [item.ref, item.result.request_id]));
        rememberVerdicts(verdicts.flatMap((verdict) => {
          const id = ids.get(verdict.ref);
          return id ? [[id, verdict] as [string, Verdict]] : [];
        }));
        if (!cancelled) setVersion((value) => value + 1);
      })
      .catch((failure) => {
        const stored = group.flatMap(({ result }) => {
          const verdict = saved?.verdicts[result.request_id];
          return verdict ? [[result.request_id, verdict] as [string, Verdict]] : [];
        });
        if (stored.length === group.length) {
          rememberVerdicts(stored);
          if (!cancelled) setVersion((value) => value + 1);
        } else if (!cancelled) setError(failure instanceof Error ? failure.message : "Verdicts are unavailable.");
      });
    return () => {
      cancelled = true;
    };
    // The key identifies the group, which is rebuilt on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { done: items.length - pending.length, waiting: Boolean(key), error, retry: () => setError("") };
}

const analystKey = "needlecast-analyst-v1";

/** A random ID that separates this browser's notes. It is not a sign-in. */
export function analystId() {
  try {
    const saved = window.localStorage.getItem(analystKey);
    if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    window.localStorage.setItem(analystKey, id);
    return id;
  } catch {
    return undefined;
  }
}
