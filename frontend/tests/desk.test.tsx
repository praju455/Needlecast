import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { jsPDF } from "jspdf";
import { act } from "react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import BudgetPage from "@/app/(app)/budget/page";
import CasesPage from "@/app/(app)/cases/page";
import MonitoringPage from "@/app/(app)/monitoring/page";
import StreamPage from "@/app/(app)/stream/page";
import { EvidenceSourceProvider } from "@/components/common/evidence-source";
import { Simulator } from "@/components/run/budget-simulator";
import { WhatIf } from "@/components/scoring/what-if";
import recording from "@/content/stream-recording.json";
import { percentile, readActivity, recordScore, summarizeActivity, timedScore } from "@/lib/activity";
import type { PublishedRun, ScoreResponse } from "@/lib/api";
import { atBudget, benchmarks, summarizeBenchmark } from "@/lib/benchmarks";
import { drawReport, printable, reportSections } from "@/lib/case-report";
import { clearCases, decideCase, readCases } from "@/lib/cases";
import { activityDrift, driftReference, exampleDrift } from "@/lib/drift";

const entries = recording.entries as { transaction: Record<string, number>; result: ScoreResponse }[];
const flagged = entries.filter(({ result }) => result.decision === "review");

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("cases", () => {
  it("opens one case per flagged input and leaves out feature values", () => {
    for (const entry of [...entries, ...entries]) recordScore({ ...entry, origin: "Test" });
    expect(readCases()).toHaveLength(flagged.length);
    expect(readActivity()).toHaveLength(entries.length * 2);
    expect(localStorage.getItem("needlecast-cases-v1")).not.toContain('"V28"');
  });

  it("ranks by risk, saves a decision, and keeps undecided cases when clearing", () => {
    for (const entry of flagged) recordScore({ ...entry, origin: "Test" });
    render(<CasesPage />);
    const scores = within(screen.getByRole("region", { name: "Fraud case queue" })).getAllByRole("row").slice(1)
      .map((row) => parseFloat(within(row).getAllByRole("cell")[1].textContent ?? ""));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));

    fireEvent.click(screen.getAllByRole("button", { name: /^Open case/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Confirmed fraud" }));
    fireEvent.change(screen.getByLabelText("Analyst notes"), { target: { value: "Card reported stolen" } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Download PDF report" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save decision" }));
    expect(readCases().filter((item) => item.status === "confirmed")).toMatchObject([
      { notes: "Card reported stolen", history: [{ status: "confirmed" }] },
    ]);
    act(() => clearCases(true));
    expect(readCases()).toHaveLength(flagged.length - 1);
  });

  it("returns the score problem as a message when storage is full", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("quota"); } });
    expect(recordScore({ ...flagged[0], origin: "Test" })).toMatch("could not save");
  });
});

describe("case report", () => {
  it("includes the decision, scores, reasons, and QSVM result", () => {
    recordScore({ ...flagged[0], origin: "Test" });
    const id = readCases()[0].id;
    decideCase(id, "verify", "Call the cardholder. ".repeat(95));
    const item = readCases()[0];
    const text = JSON.stringify(reportSections(item));
    for (const expected of ["Needs verification", "Call the cardholder", "QSVM second opinion", item.result.evidence!.shap![0].feature]) {
      expect(text).toContain(expected);
    }
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    drawReport(pdf, item);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(printable("₹500 – “ok” ಹಣ")).toBe('Rs 500 - "ok" ??');
  });
});

describe("review budget", () => {
  const curves = benchmarks.ulb.curves!;

  it("matches the published ULB benchmark", () => {
    const summary = summarizeBenchmark(curves);
    expect(summary.xgboost.averagePrecision).toBeCloseTo(0.7913, 4);
    expect(summary.hybrid.averagePrecision).toBeCloseTo(0.7959, 4);
    expect([summary.xgboost.reviews, summary.hybrid.reviews]).toEqual([62.6, 62.8]);
    for (const run of curves.runs) {
      expect([run.xgboost.frozen_caught, run.hybrid.frozen_caught]).toEqual([56, 56]);
      expect(atBudget(curves, run.xgboost, 0, 35)).toMatchObject({ caught: 0, missed: 75, precision: null });
    }
  });

  it("updates both policies when the budget changes", () => {
    render(<Simulator curves={curves} />);
    expect(screen.getByText("Both catch the same number of frauds at this budget.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Transactions to review"), { target: { value: "65" } });
    expect(screen.getByText("The hybrid catches 1 more fraud at this budget.")).toBeTruthy();
    expect(screen.getByRole("cell", { name: "57 of 75" })).toBeTruthy();
  });

  it("shows the measured IEEE-CIS results, where the hybrid adds nothing", () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<SWRConfig value={{ provider: () => new Map() }}><EvidenceSourceProvider><BudgetPage /></EvidenceSourceProvider></SWRConfig>);
    fireEvent.click(screen.getByRole("button", { name: "IEEE-CIS" }));
    expect(screen.getByLabelText("Transactions to review")).toBeTruthy();
    expect(screen.queryByRole("cell", { name: "Training pending" })).toBeNull();
    expect(screen.getByText("Both catch the same number of frauds at this budget.")).toBeTruthy();
  });
});

it("streams the recorded run without the API and opens its cases", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  render(<SWRConfig value={{ provider: () => new Map() }}><EvidenceSourceProvider><StreamPage /></EvidenceSourceProvider></SWRConfig>);
  const start = await screen.findByRole("button", { name: "Start stream" });
  fireEvent.change(screen.getByLabelText("Speed"), { target: { value: "Fast" } });
  vi.useFakeTimers();
  fireEvent.click(start);
  for (let index = 0; index < entries.length; index++) await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.getByText("Stream complete")).toBeTruthy();
  expect(readCases()).toHaveLength(flagged.length);
  expect(readCases().every((item) => item.recorded)).toBe(true);
});

it("ignores an outdated what-if response and opens no case", async () => {
  const base = flagged[0];
  const cleared = entries.find(({ result }) => result.decision === "clear")!.result;
  const replies: ((value: Response) => void)[] = [];
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => replies.push(resolve))));
  vi.useFakeTimers();
  const run = { policy_id: "other", feature_schema_id: "ulb-v1", feature_names: Object.keys(base.transaction) } as PublishedRun;
  render(<WhatIf run={run} current={JSON.stringify(base.transaction)} />);
  fireEvent.click(screen.getByRole("button", { name: "Use Single transaction input" }));
  await act(async () => { replies[0](Response.json(base.result)); await vi.advanceTimersByTimeAsync(0); });
  const amount = screen.getByLabelText("Amount");
  fireEvent.change(amount, { target: { value: "100" } });
  await act(() => vi.advanceTimersByTimeAsync(250));
  fireEvent.change(amount, { target: { value: "200" } });
  await act(() => vi.advanceTimersByTimeAsync(250));
  await act(async () => { replies[2](Response.json(base.result)); await vi.advanceTimersByTimeAsync(0); });
  await act(async () => { replies[1](Response.json(cleared)); await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByText("The decision stayed the same.")).toBeTruthy();
  expect(readCases()).toHaveLength(0);
});

describe("monitoring", () => {
  it("summarizes routes, failures, and response time", async () => {
    for (const entry of entries) recordScore({ ...entry, origin: "Test", responseMs: 20 });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(timedScore({ feature_schema_id: "ulb-v1", transaction: { Amount: 1 }, mode: "live" })).rejects.toThrow();
    expect(summarizeActivity(readActivity())).toMatchObject({
      scored: 50, failed: 1, flagged: 12, quantum: 26, fallbacks: 0, classicalOnly: 24, responseP50: 20,
    });
    expect(percentile([4, 1, 3, 2], 0.5)).toBe(2);
    expect(percentile([], 0.5)).toBeNull();
  });
});

describe("drift", () => {
  /** Random activity where every input follows the validation data, or V14 sits in its top decile. */
  function sample(rows: number, shiftV14 = false) {
    let seed = 7;
    const digit = () => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * 10);
    const v14 = Object.keys(driftReference.inputs).indexOf("V14");
    return Array.from({ length: rows }, () => ({
      at: "", recorded: false, route: "classical_only" as const, review: false, fallback: null, modelMs: null, responseMs: null,
      bins: Array.from({ length: 30 }, (_, i) => (shiftV14 && i === v14 ? 9 : digit())).join(""),
    }));
  }

  it("matches the offline robustness report", () => {
    const largest = [0, 1, 2].map((index) => exampleDrift(index).scores.filter(({ name }) => name !== "XGBoost score")[0].psi.toFixed(4));
    expect(largest).toEqual(["0.0105", "0.0519", "0.0838"]);
    const shifted = exampleDrift(3);
    expect(shifted.scores[0]).toMatchObject({ name: "V14", drifted: true });
    expect(shifted.scores[0].psi).toBeCloseTo(3.284, 3);
  });

  it("does not warn on small ordinary samples and finds a real shift", () => {
    expect(activityDrift(sample(50)).scores[0].psi).toBeGreaterThan(0.2);
    expect(activityDrift(sample(50)).drifted).toEqual([]);
    expect(activityDrift(sample(50, true)).drifted.map(({ name }) => name)).toEqual(["V14"]);
  });

  it("stores deciles only, counts repeats once, and skips other models", () => {
    for (const entry of [...entries, ...entries]) recordScore({ ...entry, origin: "Test", recorded: true });
    expect(activityDrift(readActivity()).rows).toBe(50);
    expect(readActivity()[0].bins).toMatch(/^\d{30}$/);
    expect(JSON.stringify(readActivity())).not.toContain(String(entries[0].transaction.V14));
    const { transaction, result } = entries[0];
    recordScore({ transaction, result: { ...result, classical: { ...result.classical!, model_id: "other" } }, origin: "Test" });
    expect(readActivity().at(-1)?.bins).toBeUndefined();
  });

  it("asks for more data, then shows the saved examples", () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<SWRConfig value={{ provider: () => new Map() }}><MonitoringPage /></SWRConfig>);
    expect(screen.getByText(/0 of 30 different transactions/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Compare"), { target: { value: "3" } });
    expect(screen.getByText("Drift warning")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Compare"), { target: { value: "2" } });
    expect(screen.getByText("No drift warning")).toBeTruthy();
    expect(screen.getByText(/Recall fell without a drift warning/)).toBeTruthy();
  });
});
