import { useSyncExternalStore } from "react";
import { ApiError, request } from "./api";
import { analystId } from "./assistant";
import type { CaseStatus, FraudCase } from "./cases";
import type { components } from "./types/api";

type Schemas = components["schemas"];
export type ComplianceStatus = Schemas["ComplianceStatus"];
export type PredictionRecord = Schemas["PredictionRecord"];
export type Review = Schemas["Review"];
export type ReviewAction = Review["action"];

/** Analyst actions and the case status each one records. */
export const reviewActions = {
  approve: { label: "Approve", status: "genuine" },
  reject: { label: "Reject", status: "confirmed" },
  escalate: { label: "Escalate", status: "verify" },
} as const satisfies Record<ReviewAction, { label: string; status: CaseStatus }>;

export function actionForStatus(status: CaseStatus): ReviewAction | undefined {
  return (Object.keys(reviewActions) as ReviewAction[]).find((key) => reviewActions[key].status === status);
}

const key = "needlecast-audit-token";
const listeners = new Set<() => void>();

export function readToken(): string {
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** The token stays in this tab only and is forgotten when it closes. */
export function saveToken(token: string) {
  if (token) window.sessionStorage.setItem(key, token);
  else window.sessionStorage.removeItem(key);
  notify();
}

const notify = () => listeners.forEach((listener) => listener());

let signedIn: { userId: string; getToken: () => Promise<string | null> } | undefined;

/** Set by the Clerk bridge while someone is signed in. */
export function setSignedInUser(user?: { userId: string; getToken: () => Promise<string | null> }) {
  signedIn = user;
  notify();
}

/** Changes whenever the credential does, so cached records are not shared between users. */
const credentialId = () => (signedIn ? `clerk:${signedIn.userId}` : readToken());

export function useCredential() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    credentialId,
    () => "",
  );
}

/** Clerk tokens are short lived, so ask for one at the time of each request. */
const bearer = async () => (signedIn ? (await signedIn.getToken()) ?? "" : readToken());
const authorized = (token: string) => ({ Authorization: `Bearer ${token}` });

export const readComplianceStatus = () => request<ComplianceStatus>("/api/compliance/status");

export async function readPredictions(decision: string) {
  const query = decision === "all" ? "" : `&decision=${decision}`;
  return request<Schemas["PredictionList"]>(`/api/audit/predictions?limit=50${query}`, { headers: authorized(await bearer()) });
}

export async function readReviews(action: string) {
  const query = action === "all" ? "" : `&action=${action}`;
  return request<Schemas["ReviewList"]>(`/api/audit/reviews?limit=50${query}`, { headers: authorized(await bearer()) });
}

/** Add an analyst action to the server audit trail and say what happened. Never throws. */
export async function recordReview(item: FraudCase, action: ReviewAction, comment: string): Promise<string> {
  if (!credentialId()) return "Saved in this browser only. Sign in on the Compliance page to record it on the server.";
  const analyst = analystId();
  if (!analyst) return "Saved in this browser only. This browser could not create an analyst ID.";
  try {
    const review = await request<Review>("/api/audit/reviews", {
      method: "POST",
      headers: { ...authorized(await bearer()), "Content-Type": "application/json" },
      body: JSON.stringify({
        request_id: item.result.request_id,
        case_ref: item.id,
        analyst_id: analyst,
        action,
        comment,
        ai_decision: item.result.decision,
        ai_score: item.result.final_score,
        ai_route: item.result.route,
        bundle_id: item.result.bundle_id.slice(0, 64),
        policy_id: item.result.policy_id.slice(0, 64),
      }),
    });
    return review.ai_verified
      ? "Recorded in the server audit trail."
      : "Recorded in the server audit trail. The AI result was reported by this browser.";
  } catch (failure) {
    const reason = failure instanceof ApiError ? failure.message : "Unknown error.";
    return `Saved in this browser, but not recorded on the server. ${reason}`;
  }
}
