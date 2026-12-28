import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompliancePage from "@/app/(app)/compliance/page";
import { readReviews, saveToken, setSignedInUser } from "@/lib/audit";
import { openCase, readCases } from "@/lib/cases";
import { controls, risks, standards, standardStatus } from "@/lib/compliance";

const page = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <CompliancePage />
    </SWRConfig>,
  );
const open = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ready = {
  version: "test", database_configured: true, audit_tables_ready: true,
  analyst_access_configured: true, viewer_access_configured: false, clerk_configured: false, live_model: null, activations: [],
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("compliance content", () => {
  it("cites only evidence files that exist, and none for controls that are missing", () => {
    for (const control of controls) {
      expect(control.evidence.length > 0, control.id).toBe(control.status !== "missing");
      for (const path of control.evidence) expect(existsSync(resolve(process.cwd(), "..", path)), path).toBe(true);
      if (control.status !== "implemented") expect(control.gap, control.id).not.toBe("");
    }
  });

  it("never rates a standard above its controls", () => {
    for (const standard of standards) expect(standardStatus(standard.id)).toBe("partial");
    expect(risks).toHaveLength(7);
  });
});

describe("compliance page", () => {
  it("states it is not certified and filters controls and risks", () => {
    vi.stubGlobal("fetch", vi.fn());
    page();
    expect(screen.getByRole("note").textContent).toContain("Not certified");
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "missing" } });
    expect(screen.queryByText("Input validation")).toBeNull();
    expect(screen.getByText("AI policy, roles and management review")).toBeTruthy();
    open("AI risks");
    fireEvent.change(screen.getByLabelText("Risk status"), { target: { value: "mitigated" } });
    expect(screen.getByText("QSVM execution failure")).toBeTruthy();
    expect(screen.queryByText("False negatives")).toBeNull();
  });

  it("shows an error state when the API is offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    page();
    open("Traceability");
    expect((await screen.findByRole("alert")).textContent).toContain("Could not reach the API");
  });

  it("records an escalation with its comment and shows the server history", async () => {
    openCase({
      transaction: { Amount: 50 },
      origin: "test",
      recorded: false,
      result: {
        mode: "live", disclaimer: null, schema_version: "1", request_id: "req1", bundle_id: "bundle", policy_id: "policy",
        classical: { model_id: "m", score: 0.9, elapsed_ms: 1 }, quantum: null, final_score: 0.9, threshold: 0.5,
        decision: "review", route: "classical_only", stages: [],
      },
    });
    const saved: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/compliance/status") return json(ready);
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer secret");
      if (init?.method === "POST") {
        const review = { ...JSON.parse(String(init.body)), id: 1, occurred_at: "2026-12-28T10:00:00Z", ai_verified: true };
        saved.push(review);
        return json(review, 201);
      }
      return json({ items: saved, total: saved.length });
    }));
    saveToken("secret");
    page();
    open("Human oversight");
    fireEvent.change(screen.getByLabelText("Analyst comment"), { target: { value: "Call the cardholder" } });
    fireEvent.click(screen.getByRole("button", { name: "Escalate" }));
    await screen.findByText("Recorded in the server audit trail.");
    expect(saved[0]).toMatchObject({ action: "escalate", comment: "Call the cardholder", ai_decision: "review" });
    expect(readCases()[0].status).toBe("verify");
    const history = await screen.findByRole("region", { name: "Audit history" });
    await waitFor(() => expect(within(history).getByText("Call the cardholder")).toBeTruthy());
  });
});

describe("Clerk sign-in", () => {
  it("sends a fresh session token and stops when the user signs out", async () => {
    const sent: (string | null)[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: string, init?: RequestInit) => {
      sent.push(new Headers(init?.headers).get("Authorization"));
      return json({ items: [], total: 0 });
    }));
    let issued = 0;
    saveToken("shared-token");
    setSignedInUser({ userId: "user_1", getToken: async () => `session-${++issued}` });
    await readReviews("all");
    await readReviews("all");
    setSignedInUser(undefined);
    await readReviews("all");
    expect(sent).toEqual(["Bearer session-1", "Bearer session-2", "Bearer shared-token"]);
  });
});
