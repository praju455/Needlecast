"use client";

import Link from "next/link";
import { useScrollReveal } from "@/components/landing/use-reveal";
import { HeatmapChart } from "@/components/charts/charts";
import { ModelBadge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import type { ReadResponse, RunEvidence } from "@/lib/api";
import { count, inr, percent, smallPercent } from "@/lib/format";

export function MeasuredResultsSection({
  evidence,
  evidenceLoading,
  sampleComparison,
  sampleKernel,
  sampleCircuits,
}: {
  evidence: RunEvidence | undefined;
  evidenceLoading: boolean;
  sampleComparison: ReadResponse<"/api/models/comparison"> | undefined;
  sampleKernel: ReadResponse<"/api/diagnostics/kernel"> | undefined;
  sampleCircuits: ReadResponse<"/api/diagnostics/circuits"> | undefined;
}) {
  const { ref: diagRef, visible: diagVisible } = useScrollReveal(false);
  const xgbOnly = evidence?.benchmark.find((row) => row.routing_budget === 0);
  const cascade =
    evidence?.benchmark.find((row) => row.routing_budget > 0 && row.selected) ??
    evidence?.benchmark.find((row) => row.routing_budget > 0);

  return (
    <>
      <section id="results" className="border-b border-rule bg-canvas">
        <div className="nc-rail nc-crosshair-row px-4 py-14 sm:px-8">
          <span className="nc-crosshair-tl" aria-hidden="true" />
          <span className="nc-crosshair-tr" aria-hidden="true" />

          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <p className="nc-eyebrow text-accent mb-2">04 · Measured results</p>
              <h2 className="font-sans text-3xl sm:text-4xl font-medium leading-[1.02] tracking-[-0.055em] text-ink m-0">
                Held-out test window comparison.
              </h2>
            </div>
            {evidence && (
              <div className="font-mono text-xs text-muted border border-rule bg-surface px-3 py-1.5 rounded-xs">
                Run ID: <strong className="text-ink">{evidence.run.run_id}</strong> · Seed{" "}
                <strong className="text-ink">{evidence.run.seed}</strong>
              </div>
            )}
          </div>

          {evidence && xgbOnly && cascade ? (
            <div className="space-y-6">
              <p className="text-sm text-muted max-w-3xl m-0">
                Measured on <strong className="text-ink">{count.format(evidence.test_transactions)}</strong>{" "}
                held-out transactions containing{" "}
                <strong className="text-ink">{count.format(evidence.test_fraud)}</strong> fraud cases
                (validation FPR cap {smallPercent.format(evidence.validation_fpr_cap)}). The quantum
                stage runs on an exact classical statevector simulator. On this window, the cascade and
                XGBoost alone performed very similarly; Needlecast does not claim quantum advantage.
              </p>

              <TableScroll label="Measured benchmark results">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Policy</TableHead>
                      <TableHead>Family</TableHead>
                      <TableHead>Fraud recall</TableHead>
                      <TableHead>Average precision</TableHead>
                      <TableHead>Alert volume</TableHead>
                      <TableHead>Test FPR</TableHead>
                      <TableHead>Reference cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[
                      { label: "XGBoost only (0% routed)", family: "classical" as const, row: xgbOnly },
                      {
                        label: `Cascade (${percent.format(cascade.routing_budget)} budget)`,
                        family: "cascade" as const,
                        row: cascade,
                      },
                    ].map(({ label, family, row }) => (
                      <TableRow key={label}>
                        <TableCell className="font-medium text-ink">{label}</TableCell>
                        <TableCell>
                          <ModelBadge family={family} />
                        </TableCell>
                        <TableCell className="font-mono">{percent.format(row.metrics.recall)}</TableCell>
                        <TableCell className="font-mono">{row.metrics.average_precision.toFixed(4)}</TableCell>
                        <TableCell className="font-mono">{count.format(row.metrics.alerts)}</TableCell>
                        <TableCell className="font-mono">{smallPercent.format(row.metrics.false_positive_rate)}</TableCell>
                        <TableCell className="font-mono">{inr.format(row.test_cost_inr)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableScroll>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
                <span>
                  Source: published run evidence ({evidence.run.run_id}) ·{" "}
                  {count.format(evidence.test_fraud)} fraud cases in test split.
                </span>
                <Link href="/comparison" className="font-mono text-accent hover:underline">
                  Full comparison in dashboard →
                </Link>
              </div>
            </div>
          ) : evidenceLoading ? (
            <div className="border border-rule bg-surface p-6 space-y-3 rounded-xs">
              <p className="font-mono text-xs text-muted m-0">Results load from the active run…</p>
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <div className="border border-rule bg-surface p-6 rounded-xs space-y-3">
              <p className="font-mono text-xs uppercase tracking-[0.08em] text-muted m-0">
                Results load from the active run
              </p>
              <p className="text-sm text-muted m-0">
                No active published run is currently available from the API. Start the backend with a
                published bundle to display held-out fraud recall, average precision, alert volume,
                and cost figures, or inspect{" "}
                <Link href="/comparison" className="text-accent underline underline-offset-4">
                  sample placeholder fixtures in the dashboard
                </Link>
                .
              </p>
              {sampleComparison && (
                <p className="font-mono text-[11px] text-[var(--nc-stub-ink)] m-0">
                  Placeholder mode active ({sampleComparison.run_id}) — illustrative values stay in
                  the workspace behind the Placeholder data notice.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Quantum diagnostics preview */}
      <section ref={diagRef} id="diagnostics-preview" className="border-b border-rule bg-surface">
        <div className="nc-rail nc-crosshair-row px-4 py-12 sm:px-8">
          <span className="nc-crosshair-tl" aria-hidden="true" />
          <span className="nc-crosshair-tr" aria-hidden="true" />

          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <p className="nc-eyebrow text-accent mb-2">05 · Quantum diagnostics preview</p>
              <h2 className="font-sans text-3xl sm:text-4xl font-medium leading-[1.02] tracking-[-0.055em] text-ink m-0">
                Kernel geometry and circuit depth from artifacts.
              </h2>
            </div>
            <Link href="/diagnostics" className="font-mono text-xs text-accent hover:underline">
              Open diagnostics →
            </Link>
          </div>

          {evidence?.kernel ? (
            <div className="grid gap-6 lg:grid-cols-2">
              {diagVisible ? (
                <HeatmapChart
                  matrix={evidence.kernel.matrix}
                  tableSize={Math.min(6, evidence.kernel.matrix.length)}
                  description={`Class-sorted ${evidence.kernel.name} kernel matrix from run ${evidence.run.run_id} (centered label alignment ${evidence.kernel.alignment.toFixed(4)}).`}
                />
              ) : (
                <Skeleton className="h-[360px] w-full" />
              )}
              <div className="border border-rule bg-elevated p-5 rounded-xs flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="font-sans text-[17px] font-bold leading-[1.15] tracking-[-0.035em] text-ink m-0">
                      Compiled circuit register
                    </h3>
                    <ModelBadge family="quantum" label="QSVM Simulator" />
                  </div>
                  <p className="text-sm text-muted m-0">
                    Measured raw and transpiled gate counts across candidate feature maps on the
                    synthetic line topology.
                  </p>
                </div>
                <TableScroll label="Measured circuits">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Map</TableHead>
                        <TableHead>Qubits</TableHead>
                        <TableHead>Raw depth</TableHead>
                        <TableHead>Transpiled</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {evidence.circuits.map((c) => (
                        <TableRow key={c.name}>
                          <TableCell className="font-mono">{c.name}</TableCell>
                          <TableCell className="font-mono">{c.width}</TableCell>
                          <TableCell className="font-mono">{c.depth}</TableCell>
                          <TableCell className="font-mono">{c.transpiled_depth}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableScroll>
              </div>
            </div>
          ) : sampleKernel || sampleCircuits ? (
            <div className="grid gap-6 lg:grid-cols-2">
              {sampleKernel &&
                (diagVisible ? (
                  <HeatmapChart
                    matrix={sampleKernel.data.matrix}
                    tableSize={6}
                    description="Placeholder data: illustrative class-sorted kernel similarity matrix from sample fixtures."
                  />
                ) : (
                  <Skeleton className="h-[360px] w-full" />
                ))}
              {sampleCircuits && (
                <div className="border border-rule bg-elevated p-5 rounded-xs">
                  <h3 className="font-sans text-[17px] font-bold leading-[1.15] tracking-[-0.035em] text-ink m-0 mb-2">
                    Placeholder circuit register
                  </h3>
                  <p className="text-sm text-muted mb-4">
                    Sample artifact summary showing circuit width, depth, and gate count.
                  </p>
                  <TableScroll label="Sample circuits">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Circuit</TableHead>
                          <TableHead>Width</TableHead>
                          <TableHead>Depth</TableHead>
                          <TableHead>Gates</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sampleCircuits.data.circuits.map((c) => (
                          <TableRow key={c.name}>
                            <TableCell className="font-mono">{c.name}</TableCell>
                            <TableCell className="font-mono">{c.width}</TableCell>
                            <TableCell className="font-mono">{c.depth}</TableCell>
                            <TableCell className="font-mono">{c.gates}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableScroll>
                </div>
              )}
            </div>
          ) : (
            <div className="border border-rule bg-elevated p-6 rounded-xs font-mono text-xs text-muted">
              Kernel heatmaps and circuit diagnostics load from the active run or sample artifacts
              when the API is running.
            </div>
          )}
        </div>
      </section>
    </>
  );
}
