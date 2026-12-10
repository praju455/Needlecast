"use client";

import { useState } from "react";
import { TransactionCard } from "@/components/brand/transaction-card";
import { demoAmount, demoCases, demoPolicyId, demoTransaction } from "@/components/scoring/demo-cases";
import { Button } from "@/components/ui/button";
import { score, type PublishedRun, type ScoreResponse } from "@/lib/api";

export function LiveTryItSection({
  apiReachable,
  activeRun,
}: {
  apiReachable: boolean;
  activeRun: PublishedRun | undefined;
}) {
  const [trace, setTrace] = useState<{ result: ScoreResponse; label: string; amount?: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = trace?.result;
  const hybridDemo = activeRun?.quantum_routing_enabled && activeRun.policy_id === demoPolicyId;
  const sampleCases = [
    { label: "Score sample classical case", amount: 2 },
    { label: "Score sample borderline case", amount: 0.54 },
  ];
  const cases = activeRun
    ? hybridDemo ? demoCases : [{ label: "Score a synthetic transaction" }]
    : sampleCases;

  async function runDemo(index: number) {
    if (!apiReachable) return;
    const { label } = cases[index];
    setBusy(true);
    setError(null);
    setTrace(undefined);
    try {
      if (activeRun) {
        const transaction = hybridDemo
          ? demoTransaction(demoCases[index].features)
          : Object.fromEntries(
              activeRun.feature_names.map((name) => [name, name === "Amount" ? demoAmount : 0]),
            );
        const res = await score({
          feature_schema_id: activeRun.feature_schema_id,
          transaction,
          explain: false,
          mode: "live",
        });
        setTrace({ result: res, label });
      } else {
        const { amount } = sampleCases[index];
        const res = await score({
          feature_schema_id: "sample-v1",
          transaction: { amount },
          mode: "stub",
        });
        setTrace({ result: res, label, amount });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete scoring request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="try-it" className="border-b border-rule bg-surface">
      <div className="nc-rail nc-crosshair-row px-4 py-12 sm:px-8">
        <span className="nc-crosshair-tl" aria-hidden="true" />
        <span className="nc-crosshair-tr" aria-hidden="true" />

        <div className="grid gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-center">
          <div>
            <p className="nc-eyebrow text-accent mb-2">03 · Interactive scorer</p>
            <h2 className="font-mono text-2xl font-medium tracking-tight text-ink m-0">
              Try a live scoring call.
            </h2>
            <p className="mt-3 text-sm text-muted">
              {activeRun
                ? `Connected to published bundle ${activeRun.run_id}. Send a built-in synthetic vector through POST /api/score to inspect the live route.`
                : apiReachable
                  ? "Connected to the API in sample demo mode. Run a built-in demo input to inspect the stub routing trace."
                  : "Start the API to try this live scoring preview."}
            </p>

            {apiReachable ? (
              <div className="mt-5 flex flex-wrap gap-2.5">
                {cases.map((example, idx) => (
                  <Button
                    key={example.label}
                    variant={cases.length === 1 || idx === 1 ? "primary" : "secondary"}
                    size="md"
                    ticks={idx === 1}
                    disabled={busy}
                    onClick={() => void runDemo(idx)}
                  >
                    {example.label}
                  </Button>
                ))}
              </div>
            ) : (
              <div className="mt-5 border border-rule bg-terminal p-3.5 font-mono text-xs text-[#edf4f5] rounded-xs">
                <div className="text-[#93aab1] mb-1"># Start the API and dashboard locally</div>
                <code>make dev</code>
              </div>
            )}
            {error && (
              <p role="alert" className="mt-3 text-xs font-mono text-danger">
                {error}
              </p>
            )}
          </div>

          <div>
            {result && trace ? (
              <TransactionCard
                title={trace.label}
                cardLast4={trace.label.includes("borderline") ? "9047" : "4821"}
                amountInr={trace.amount}
                merchantCategory={result.mode === "live" ? "Live demo vector" : "Sample stub trace"}
                timestamp={result.mode === "live" ? "Live scoring response" : "Sample response"}
                classicalScore={result.classical.score}
                bandStatus={
                  result.route === "quantum_rescored"
                    ? "Inside band"
                    : result.route === "classical_fallback"
                      ? "Fallback path"
                      : "QSVM skipped"
                }
                quantumScore={result.quantum?.score ?? null}
                quantumStatus={
                  result.quantum
                    ? `${(result.quantum.score * 100).toFixed(1)}%`
                    : result.fallback_reason ?? "Skipped"
                }
                decision={result.decision}
                route={result.route}
                fallbackReason={result.fallback_reason}
                illustrative={result.mode !== "live"}
                bundleId={result.mode === "live" ? result.bundle_id : undefined}
                tone={
                  result.route === "quantum_rescored"
                    ? "borderline"
                    : result.route === "classical_fallback"
                      ? "fallback"
                      : result.decision === "review"
                        ? "high"
                        : "clear"
                }
                compact
              />
            ) : (
              <div className="border border-dashed border-rule-strong bg-elevated p-8 text-center rounded-xs">
                <p className="font-mono text-xs uppercase tracking-[0.1em] text-muted m-0">
                  {apiReachable
                    ? "Select a demo case to inspect its live transaction card and route trace."
                    : "Start the API to try this — the trace card renders here once /api/score responds."}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
