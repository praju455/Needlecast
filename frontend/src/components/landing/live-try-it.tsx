"use client";

import { useState } from "react";
import { TransactionCard } from "@/components/brand/transaction-card";
import { demoCases } from "@/components/scoring/demo-cases";
import { Button } from "@/components/ui/button";
import { score, type PublishedRun, type ScoreResponse } from "@/lib/api";

export function LiveTryItSection({
  apiReachable,
  activeRun,
}: {
  apiReachable: boolean;
  activeRun: PublishedRun | undefined;
}) {
  const [result, setResult] = useState<ScoreResponse | null>(null);
  const [selectedLabel, setSelectedLabel] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runDemo(index: number) {
    if (!apiReachable) return;
    const demo = demoCases[index];
    setBusy(true);
    setError(null);
    setSelectedLabel(demo.label);
    try {
      if (activeRun) {
        const features = Object.fromEntries(
          demo.features.map((value, idx) => [`V${idx + 1}`, value]),
        );
        const res = await score({
          feature_schema_id: activeRun.feature_schema_id,
          transaction: { ...features, Amount: 42.5 },
          explain: false,
          mode: "live",
        });
        setResult(res);
      } else {
        const res = await score({
          feature_schema_id: "sample-v1",
          transaction: { amount: index === 0 ? 5 : 42.5 },
          mode: "stub",
        });
        setResult(res);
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
            <h2 className="font-sans text-3xl sm:text-4xl font-medium leading-[1.02] tracking-[-0.055em] text-ink m-0">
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
                {demoCases.map((example, idx) => (
                  <Button
                    key={example.label}
                    variant={idx === 1 ? "primary" : "secondary"}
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
            {result ? (
              <TransactionCard
                title={selectedLabel || "Scored transaction"}
                cardLast4={selectedLabel.includes("borderline") ? "9047" : "4821"}
                amountInr={42.5}
                merchantCategory={result.mode === "live" ? "Live demo vector" : "Sample stub trace"}
                timestamp={result.mode === "live" ? "Live scoring response" : "Sample response"}
                classicalScore={result.classical.score}
                bandStatus={
                  result.route === "quantum_rescored"
                    ? "Inside band"
                    : result.route === "classical_fallback"
                      ? "Fallback path"
                      : "Outside band"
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
