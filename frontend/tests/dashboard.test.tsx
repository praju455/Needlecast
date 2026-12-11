import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";

import ScoringPage from "@/app/(app)/scoring/page";
import { EvidenceSourceControls, EvidenceSourceProvider } from "@/components/common/evidence-source";
import { PlaceholderBanner } from "@/components/common/placeholder-banner";
import { demoCases, demoPolicyId, demoTransaction } from "@/components/scoring/demo-cases";
import { ScoreTrace } from "@/components/scoring/trace";
import { parseTransactions } from "@/components/scoring/transaction-csv";
import { readApi, score, type ScoreResponse } from "@/lib/api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("placeholder dashboard", () => {
  it("shows a persistent data notice", () => {
    render(<PlaceholderBanner />);
    expect(screen.getByText("Placeholder data")).toBeTruthy();
  });

  it("marks a bypassed quantum stage as skipped", () => {
    const result = {
      mode: "stub",
      decision: "clear",
      threshold: 0.6,
      final_score: 0.17,
      stages: [{ name: "Quantum re-score", invoked: false, score: null, latency_ms: null, notes: "Bypass" }],
    } as ScoreResponse;
    render(<ScoreTrace result={result} />);
    expect(screen.getByText("Skipped").closest("li")?.dataset.invoked).toBe("false");
  });
});

describe("typed API client", () => {
  it("normalizes safe server errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ code: "artifact_missing", message: "Generate samples.", request_id: "sample" }),
      { status: 404 },
    )));
    await expect(readApi("/api/datasets")).rejects.toMatchObject({
      code: "artifact_missing", message: "Generate samples.", requestId: "sample",
    });
  });

  it("posts a labelled sample", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ mode: "stub" })));
    vi.stubGlobal("fetch", fetch);
    await score({ feature_schema_id: "sample-v1", transaction: { amount: 5 }, mode: "stub" });
    expect(fetch).toHaveBeenCalledWith("/api/score", expect.objectContaining({
      method: "POST", body: expect.stringContaining('"mode":"stub"'),
    }));
  });
});

describe("published scoring trace", () => {
  const scoreResult: ScoreResponse = {
    request_id: "trace-001",
    mode: "live",
    bundle_id: "ulb-classical",
    policy_id: "policy",
    classical: { model_id: "xgboost", score: 0.71, elapsed_ms: 0.3 },
    quantum: null,
    final_score: 0.71,
    threshold: 0.65,
    decision: "review",
    route: "classical_fallback",
    fallback_reason: "quantum_timeout",
    stages: [{ name: "Quantum re-score", invoked: true, score: null, latency_ms: 20, notes: "Timeout" }],
    evidence: { shap: [{ feature: "V4", margin_contribution: -0.25 }], support_similarities: [] },
  };

  it("shows the actual bundle, timeout, applied threshold, and contribution", () => {
    render(<ScoreTrace result={scoreResult} />);
    expect(screen.getByText("ulb-classical")).toBeTruthy();
    expect(screen.getByText("Quantum stage timed out. Applied the classical threshold.")).toBeTruthy();
    expect(screen.getByText(/65% threshold/)).toBeTruthy();
    expect(screen.getByRole("cell", { name: "-0.250" })).toBeTruthy();
    expect(screen.queryByText("Nearest QSVM support matches")).toBeNull();
  });

  it("shows rank-only support matches and a disabled review threshold", () => {
    render(<ScoreTrace result={{ ...scoreResult, route: "quantum_rescored", fallback_reason: null, threshold: null,
      evidence: { support_similarities: [0.9, 0.8, 0.7] } }} />);
    expect(screen.getByText(/Review disabled for this route/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Nearest QSVM support matches" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "90%" })).toBeTruthy();
  });

  it("explains when the second score changes the review recommendation", () => {
    render(<ScoreTrace result={{ ...scoreResult, route: "quantum_rescored", fallback_reason: null, classical_decision: "clear" }} />);
    expect(screen.getByText("Review recommendation changed")).toBeTruthy();
    expect(screen.getByText("XGBoost alone would clear this case.")).toBeTruthy();
  });

  it("runs the active hybrid demo and loads the same cases into the batch form", async () => {
    const featureNames = Object.keys(demoTransaction(demoCases[0].features));
    const fetch = vi.fn((path: string) => Promise.resolve(Response.json(
      path === "/api/runs/active"
        ? { run_id: "ulb-hybrid-demo", policy_id: demoPolicyId, quantum_routing_enabled: true,
          feature_schema_id: "ulb-v1", feature_names: featureNames }
        : { ...scoreResult, bundle_id: "ulb-hybrid-demo", policy_id: demoPolicyId,
          route: "quantum_rescored", fallback_reason: null, classical_decision: "clear" },
    )));
    vi.stubGlobal("fetch", fetch);
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <EvidenceSourceProvider>
          <EvidenceSourceControls scoring />
          <ScoringPage />
        </EvidenceSourceProvider>
      </SWRConfig>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Score borderline case" }));
    expect(await screen.findByText("Review recommendation changed")).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/api/score", expect.objectContaining({
      body: JSON.stringify({ feature_schema_id: "ulb-v1",
        transaction: demoTransaction(demoCases[1].features), explain: true, mode: "live" }),
    }));
    expect(screen.queryByLabelText("Published run ID")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Batch review" }));
    fireEvent.click(screen.getByRole("button", { name: "Load demo CSV" }));
    const csv = screen.getByLabelText<HTMLTextAreaElement>("CSV contents").value;
    expect(parseTransactions(csv, featureNames).map(({ transaction }) => transaction)).toEqual(
      demoCases.map(({ features }) => demoTransaction(features)),
    );
  });
});

it("accepts quoted CSV fields and rejects invalid inputs before scoring", () => {
  expect(parseTransactions('\uFEFF"Class","Amount","V1"\r\n"1","42.5","-1e-3"\r\n', ["V1", "Amount"])).toEqual([
    { line: 2, transaction: { V1: -0.001, Amount: 42.5 } },
  ]);
  expect(() => parseTransactions("V1,Amount\n0,\n", ["V1", "Amount"])).toThrow("Line 2 has an invalid Amount value.");
});
