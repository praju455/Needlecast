import type { ScoreResponse, Verdict } from "./api";
import { createLocalList, isRecord } from "./local-store";

export const caseStatuses = {
  open: "Open",
  verify: "Needs verification",
  confirmed: "Confirmed fraud",
  genuine: "Genuine",
} as const;
export type CaseStatus = keyof typeof caseStatuses;

export type FraudCase = {
  id: string;
  createdAt: string;
  origin: string;
  recorded: boolean;
  amount: number;
  result: ScoreResponse;
  verdict?: Verdict;
  status: CaseStatus;
  notes: string;
  history: { at: string; status: CaseStatus; notes: string }[];
};

export const maxCases = 500;

const store = createLocalList<FraudCase>(
  "needlecast-cases-v1",
  (value): value is FraudCase =>
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.origin === "string" &&
    typeof value.amount === "number" &&
    typeof value.notes === "string" &&
    typeof value.status === "string" &&
    Object.hasOwn(caseStatuses, value.status) &&
    Array.isArray(value.history) &&
    isRecord(value.result) &&
    typeof value.result.final_score === "number" &&
    Array.isArray(value.result.stages),
);

export const useCases = store.useItems;
export const readCases = store.read;

/** Derive a stable ID so scoring the same input again reopens the existing case. */
export function caseId(policyId: string, transaction: Record<string, number>) {
  const text = policyId + JSON.stringify(Object.entries(transaction).sort(([a], [b]) => (a < b ? -1 : 1)));
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & b) + (a >>> 0);
  return `NC-${hash.toString(36).toUpperCase().padStart(11, "0")}`;
}

export function openCase(input: {
  transaction: Record<string, number>;
  result: ScoreResponse;
  origin: string;
  recorded: boolean;
}) {
  const id = caseId(input.result.policy_id, input.transaction);
  const cases = store.read();
  if (cases.some((item) => item.id === id)) return;
  if (cases.length >= maxCases) {
    throw new Error(`The case queue holds ${maxCases} cases. Clear resolved cases to add more.`);
  }
  store.write([
    ...cases,
    {
      id,
      createdAt: new Date().toISOString(),
      origin: input.origin,
      recorded: input.recorded,
      amount: input.transaction.Amount ?? 0,
      result: input.result,
      status: "open",
      notes: "",
      history: [],
    },
  ]);
}

export function decideCase(id: string, status: CaseStatus, notes: string) {
  store.write(
    store.read().map((item) =>
      item.id === id
        ? { ...item, status, notes, history: [...item.history, { at: new Date().toISOString(), status, notes }] }
        : item,
    ),
  );
}

/** Keep the suggestion with its case. An AI verdict replaces a rule-based one, never the reverse. */
export function attachVerdicts(verdicts: Map<string, Verdict>) {
  const cases = store.read();
  const next = cases.map((item) => {
    const verdict = verdicts.get(item.result.request_id);
    return verdict && (!item.verdict || verdict.source === "ai") ? { ...item, verdict } : item;
  });
  if (next.some((item, index) => item !== cases[index])) store.write(next);
}

const matching = { likely_fraud: "confirmed", likely_legitimate: "genuine" } as const;

/** Compare clear suggestions with final decisions. This measures agreement, not accuracy. */
export function suggestionAgreement(cases: FraudCase[]) {
  const decided = cases.filter((item) => item.status === "confirmed" || item.status === "genuine");
  const compared = decided.flatMap((item) =>
    item.verdict && item.verdict.action !== "needs_checks" ? [matching[item.verdict.action] === item.status] : [],
  );
  return {
    decided: decided.length,
    compared: compared.length,
    agreed: compared.filter(Boolean).length,
    checks: decided.filter((item) => item.verdict?.action === "needs_checks").length,
  };
}

export function clearCases(resolvedOnly: boolean) {
  store.write(
    resolvedOnly
      ? store.read().filter((item) => item.status === "open" || item.status === "verify")
      : [],
  );
}

export function byRisk(a: FraudCase, b: FraudCase) {
  return b.result.final_score - a.result.final_score || a.createdAt.localeCompare(b.createdAt);
}
