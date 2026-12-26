import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CasesPage from "@/app/(app)/cases/page";
import { plain } from "@/components/assistant/chat";
import { BatchVerdicts, InspectedVerdict } from "@/components/assistant/verdict";
import recording from "@/content/stream-recording.json";
import saved from "@/content/stream-verdicts.json";
import { recordScore } from "@/lib/activity";
import type { ChatItem, ScoredItem, ScoreResponse, Verdict } from "@/lib/api";
import type { SavedVerdicts } from "@/lib/assistant";
import { reportSections } from "@/lib/case-report";
import { attachVerdicts, decideCase, readCases, suggestionAgreement } from "@/lib/cases";

const entries = recording.entries as { transaction: Record<string, number>; result: ScoreResponse }[];
const flagged = entries.filter(({ result }) => result.decision === "review");
const offline = saved as SavedVerdicts;
const calls: { path: string; body: Record<string, unknown> }[] = [];
let handlers: Record<string, (body: never) => unknown>;
let serial = 0;

/** Fresh request IDs keep the in-memory verdicts of one test out of the next. */
function items(rows: typeof entries): ChatItem[] {
  return rows.map(({ transaction, result }, index) => ({
    ref: `Line ${index + 1}`, amount: transaction.Amount, transaction, result: { ...result, request_id: `test-${serial++}` },
  }));
}
const verdict = (ref: string, changes: Partial<Verdict> = {}): Verdict => ({
  ref, source: "ai", model: "groq:test", action: "needs_checks", summary: `Reason for ${ref}.`,
  evidence: ["The final score is above the threshold."], missing: "V1–V28 are anonymized.", next_step: "Call the cardholder.", ...changes,
});
const show = (node: React.ReactNode) => render(<SWRConfig value={{ provider: () => new Map() }}>{node}</SWRConfig>);
const sent = (path: string) => calls.filter((call) => call.path === path);

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  });
  calls.length = 0;
  handlers = {
    status: () => ({ model: "groq:test", backup: null, memory: false }),
    verdicts: ({ items: group }: { items: ScoredItem[] }) => ({ verdicts: group.map((item) => verdict(item.ref)) }),
    summary: () => ({ ...offline.summary, source: "ai", model: "groq:test", overview: "Start with the highest score." }),
  };
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    const name = path.replace("/api/assistant/", "");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ path: name, body });
    if (!handlers[name]) throw new TypeError("offline");
    return new Response(JSON.stringify(handlers[name](body as never)));
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("batch verdicts", () => {
  it("explains every transaction in groups of ten and leaves out the raw inputs", async () => {
    show(<BatchVerdicts items={items(entries.slice(0, 25))} complete />);
    await screen.findByText("25 of 25 explained.");
    await screen.findByText("Start with the highest score.");
    expect(sent("verdicts").map(({ body }) => (body.items as unknown[]).length)).toEqual([10, 10, 5]);
    expect(JSON.stringify([...sent("verdicts"), ...sent("summary")])).not.toContain('"V28":');
  });

  it("shows the inspected transaction's own verdict when it arrives, without another request", async () => {
    const rows = items(entries.slice(25, 30));
    show(<><InspectedVerdict item={rows[3]} /><BatchVerdicts items={rows} complete /></>);
    const panel = screen.getByRole("region", { name: `Verdict for ${rows[3].ref}` });
    expect(panel.textContent).toContain("as soon as it is written");
    await waitFor(() => expect(panel.textContent).toContain("Next step:"));
    expect(sent("verdicts")).toHaveLength(1);
  });

  it("waits for a full group while scoring is still running", async () => {
    const rows = items(entries.slice(0, 9));
    show(<BatchVerdicts items={rows} complete={false} />);
    await Promise.resolve();
    expect(sent("verdicts")).toHaveLength(0);
    expect(screen.queryByText("Batch summary")).toBeNull();
  });

  it("uses the saved verdicts for the recorded stream when the API is offline", async () => {
    handlers = {};
    const rows = entries.map(({ transaction, result }, index) => ({ ref: `Transaction ${index + 1}`, amount: transaction.Amount, result }));
    expect(Object.keys(offline.verdicts)).toEqual(entries.map(({ result }) => result.request_id));
    show(<BatchVerdicts items={rows} complete saved={offline} />);
    await screen.findByText("50 of 50 explained.");
    await screen.findByText(offline.summary.overview);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the failure and retries", async () => {
    const working = handlers.verdicts;
    delete (handlers as Partial<typeof handlers>).verdicts;
    show(<BatchVerdicts items={items(entries.slice(0, 2))} complete />);
    await screen.findByText(/Verdicts are unavailable/);
    handlers.verdicts = working;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("2 of 2 explained.");
  });
});

describe("chat", () => {
  it("shows what the assistant used and warns about unmatched figures", async () => {
    handlers.chat = () => ({ reply: "It might drop to 12%.", model: "groq:test", tools_used: ["find_similar"], notes_used: [], unverified_numbers: ["12"] });
    show(<BatchVerdicts items={items(entries.slice(0, 2))} complete />);
    fireEvent.change(await screen.findByLabelText("Your question"), { target: { value: "What if the amount were 5?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await screen.findByText("It might drop to 12%.");
    screen.getByText(/compared similar transactions/);
    screen.getByText(/did not match the model data: 12/);
    expect(sent("chat")[0].body.analyst_id).toBeUndefined();
  });

  it("explains how to turn chat on when no model is set", async () => {
    handlers.status = () => ({ model: null, backup: null, memory: false });
    show(<BatchVerdicts items={items(entries.slice(0, 1))} complete />);
    await screen.findByText(/Set LLM_MODEL/);
  });
});

describe("case verdicts", () => {
  it("saves the verdict with the case and prints it in the report", async () => {
    const [entry] = items([flagged[0]]);
    recordScore({ transaction: entry.transaction!, result: entry.result, origin: "Test" });
    show(<CasesPage />);
    fireEvent.click(screen.getByRole("button", { name: /^Open case/ }));
    await screen.findByText(/^Reason for NC-/);
    await waitFor(() => expect(readCases()[0].verdict?.source).toBe("ai"));
    expect(JSON.stringify(reportSections(readCases()[0]))).toContain("Written by AI (groq:test)");
  });

  it("remembers a note only when the analyst asks", async () => {
    handlers.status = () => ({ model: "groq:test", backup: null, memory: true });
    handlers.notes = () => ({ accepted: true });
    handlers["notes/search"] = () => ({ notes: [] });
    const [entry] = items([flagged[0]]);
    recordScore({ transaction: entry.transaction!, result: entry.result, origin: "Test" });
    show(<CasesPage />);
    fireEvent.click(screen.getByRole("button", { name: /^Open case/ }));
    const remember = await screen.findByLabelText<HTMLInputElement>(/Let the assistant remember/);
    fireEvent.click(screen.getByRole("button", { name: "Genuine" }));
    fireEvent.change(screen.getByLabelText("Analyst notes"), { target: { value: "Cardholder confirmed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save decision" }));
    await screen.findByText(/^Decision saved/);
    expect(sent("notes")).toHaveLength(0);
    fireEvent.click(remember);
    fireEvent.click(screen.getByRole("button", { name: "Save decision" }));
    await screen.findByText(/will remember this note/);
    expect(sent("notes")).toHaveLength(1);
    expect(String(sent("notes")[0].body.text)).toContain("was marked genuine");
  });

  it("measures agreement only for clear suggestions", () => {
    for (const entry of flagged.slice(0, 3)) recordScore({ ...entry, origin: "Test" });
    const [first, second, third] = readCases();
    attachVerdicts(new Map([
      [first.result.request_id, verdict("a", { action: "likely_fraud" })],
      [second.result.request_id, verdict("b", { action: "likely_fraud" })],
      [third.result.request_id, verdict("c")],
    ]));
    attachVerdicts(new Map([[first.result.request_id, verdict("a", { source: "rules", action: "needs_checks" })]]));
    decideCase(first.id, "confirmed", "");
    decideCase(second.id, "genuine", "");
    decideCase(third.id, "confirmed", "");
    expect(suggestionAgreement(readCases())).toEqual({ decided: 3, compared: 2, agreed: 1, checks: 1 });
  });
});

it("chat replies drop Markdown bold but keep other asterisks", () => {
  expect(plain("It was **flagged** at **30.2%**. 2 * 3")).toBe("It was flagged at 30.2%. 2 * 3");
});
