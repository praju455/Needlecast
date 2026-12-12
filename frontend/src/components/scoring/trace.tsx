import Link from "next/link";
import { TransactionCard } from "@/components/brand/transaction-card";
import { DataTable } from "@/components/charts/charts";
import { MeterBar } from "@/components/dashboard/primitives";
import { Badge } from "@/components/ui/badge";
import { TableScroll } from "@/components/ui/table";
import type { ScoreResponse } from "@/lib/api";
import { percent } from "@/lib/format";

const routes = {
  classical_only: "Classical only",
  quantum_rescored: "Quantum re-scored",
  classical_fallback: "Classical fallback",
};

function clampPct(value: number) {
  return Math.max(0, Math.min(100, value * 100));
}

export function ScoreTrace({ result }: { result: ScoreResponse }) {
  const reason =
    result.fallback_reason === "quantum_timeout"
      ? "Quantum stage timed out."
      : result.fallback_reason === "quantum_unavailable"
        ? "Quantum score was unavailable."
        : null;
  const supportingMatches = result.evidence?.support_similarities ?? [];

  const classicalScore = result.classical?.score ?? result.final_score;
  const quantumScore = result.quantum?.score ?? null;
  const threshold = result.threshold ?? null;
  const route = result.route ?? "classical_only";

  const maxLatency = Math.max(
    0.01,
    ...result.stages.map((s) => (typeof s.latency_ms === "number" ? s.latency_ms : 0)),
  );
  const maxAbsShap = Math.max(
    0.01,
    ...(result.evidence?.shap ?? []).map((item) => Math.abs(item.margin_contribution)),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-mono text-sm font-medium uppercase tracking-[0.12em] text-ink m-0">
          Scoring trace
        </h2>
        <Badge tone={result.decision === "review" ? "danger" : "ok"}>
          {result.decision === "review" ? "Send to review" : "Clear"}
        </Badge>
      </div>

      <TransactionCard
        title={result.mode === "live" ? "Live scoring trace" : "Sample scoring trace"}
        cardLast4={result.request_id ? result.request_id.slice(-4).toUpperCase() : "0001"}
        cardholder={result.mode === "live" ? "LIVE SCORING REQUEST" : "SYNTHETIC TRACE PAYLOAD"}
        merchantCategory={result.mode === "live" ? "Published bundle evaluation" : "Sample stub mode"}
        timestamp={result.request_id ? `Req ${result.request_id.slice(0, 10)}` : "Sample request"}
        classicalScore={classicalScore}
        bandStatus={
          route === "quantum_rescored"
            ? "Inside band"
            : route === "classical_fallback"
              ? "Fallback path"
              : "QSVM skipped"
        }
        quantumScore={quantumScore}
        quantumStatus={
          quantumScore != null
            ? percent.format(quantumScore)
            : result.fallback_reason === "quantum_timeout"
              ? "timed out"
              : result.fallback_reason === "quantum_unavailable"
                ? "unavailable"
                : "skipped"
        }
        decision={result.decision}
        route={route}
        fallbackReason={result.fallback_reason}
        illustrative={result.mode !== "live"}
        bundleId={result.mode === "live" ? result.bundle_id : undefined}
        tone={
          route === "quantum_rescored"
            ? "borderline"
            : route === "classical_fallback"
              ? "fallback"
              : result.decision === "review"
                ? "high"
                : "clear"
        }
        compact
        className="max-w-lg"
      />

      <div className="border border-rule bg-elevated p-4 space-y-3">
        <p className="m-0 text-sm">
          <strong>{result.decision === "review" ? "Send to review" : "Clear"}</strong>
          {" · "}
          <span className="font-mono">{percent.format(result.final_score)}</span> score
          {threshold === null
            ? " · Review disabled for this route"
            : ` and ${percent.format(threshold)} threshold`}
        </p>

        <dl className="trace-meta m-0">
          <div>
            <dt>Mode</dt>
            <dd>{result.mode === "live" ? "Live scoring" : "Sample demo"}</dd>
          </div>
          <div>
            <dt>Bundle</dt>
            <dd>{result.bundle_id}</dd>
          </div>
          <div>
            <dt>Route</dt>
            <dd>{routes[route]}</dd>
          </div>
        </dl>

        <div className="pt-2 border-t border-rule">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted mb-2">
            <span>Score axis (0% – 100%)</span>
            <span className="flex flex-wrap gap-3 normal-case tracking-normal">
              <span>● Classical {percent.format(classicalScore)}</span>
              {quantumScore != null && <span>◆ Quantum {percent.format(quantumScore)}</span>}
              <span>■ Final {percent.format(result.final_score)}</span>
            </span>
          </div>
          <div
            role="img"
            aria-label={`Score axis showing final score ${percent.format(result.final_score)}${threshold !== null ? ` against ${percent.format(threshold)} threshold` : ""}`}
            className="relative h-6 border border-rule bg-surface overflow-hidden"
          >
            {threshold !== null && (
              <div
                title={`Threshold: ${percent.format(threshold)}`}
                style={{ left: `${clampPct(threshold)}%` }}
                className="absolute inset-y-0 w-0.5 bg-warn z-10"
              />
            )}
            <div
              title={`Classical: ${percent.format(classicalScore)}`}
              style={{ left: `calc(${clampPct(classicalScore)}% - 5px)` }}
              className="absolute top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-[var(--nc-model-classical)] z-20"
            />
            {quantumScore != null && (
              <div
                title={`Quantum: ${percent.format(quantumScore)}`}
                style={{ left: `calc(${clampPct(quantumScore)}% - 5px)` }}
                className="absolute top-1/2 -translate-y-1/2 h-2.5 w-2.5 rotate-45 bg-[var(--nc-model-quantum)] z-20"
              />
            )}
            <div
              title={`Final: ${percent.format(result.final_score)}`}
              style={{ left: `calc(${clampPct(result.final_score)}% - 5px)` }}
              className="absolute top-1/2 -translate-y-1/2 h-2.5 w-2.5 bg-[var(--nc-model-cascade)] ring-2 ring-surface z-30"
            />
          </div>
        </div>
      </div>

      {route === "quantum_rescored" && result.classical_decision && (
        <div className="notice notice-live m-0">
          <strong>
            {result.classical_decision === result.decision
              ? "Review recommendation stayed the same"
              : "Review recommendation changed"}
          </strong>
          <span>
            XGBoost alone would{" "}
            {result.classical_decision === "review" ? "send to review" : "clear"} this case.
          </span>
        </div>
      )}

      {reason && (
        <p className="run-guidance font-mono text-xs text-warn">
          {reason} Applied the classical threshold.
        </p>
      )}

      <div>
        <h3 className="nc-eyebrow text-muted mb-2">Stage pipeline & latency</h3>
        <ol className="trace m-0">
          {result.stages.map((stage) => (
            <li key={stage.name} data-invoked={stage.invoked} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="font-mono text-xs text-ink">{stage.name}</strong>
                <div className="font-mono text-xs tabular-nums">
                  <span>
                    {!stage.invoked
                      ? "Skipped"
                      : stage.score == null
                        ? "Unavailable"
                        : percent.format(stage.score)}
                  </span>
                  {stage.latency_ms != null && (
                    <span className="text-muted"> · {stage.latency_ms.toFixed(2)} ms</span>
                  )}
                </div>
              </div>
              {stage.invoked && stage.latency_ms != null && (
                <div className="h-1 w-full bg-elevated overflow-hidden">
                  <div
                    style={{ width: `${Math.max(4, Math.min(100, (stage.latency_ms / maxLatency) * 100))}%` }}
                    className="h-full bg-accent/70"
                  />
                </div>
              )}
              <p className="muted mt-1 mb-0 text-xs">{stage.notes}</p>
            </li>
          ))}
        </ol>
      </div>

      {result.mode === "live" && route === "quantum_rescored" && (
        <p className="run-guidance text-xs">
          <Link href="/diagnostics" className="font-mono text-accent underline underline-offset-4">
            Inspect the QSVM circuit diagnostics →
          </Link>
        </p>
      )}

      {result.mode === "live" && (
        <div className="space-y-4 border-t border-rule pt-4">
          <div>
            <h2 className="font-mono text-[11px] font-normal uppercase tracking-[0.16em] text-ink m-0 mb-1">
              Classical feature contributions
            </h2>
            {result.evidence?.shap?.length ? (
              <div className="space-y-3">
                <p className="muted text-xs mb-0">
                  Largest TreeSHAP contributions to the raw XGBoost margin, before calibration.
                </p>
                <div className="space-y-2 border border-rule bg-elevated p-3">
                  {result.evidence.shap.slice(0, 6).map((item) => (
                    <MeterBar
                      key={item.feature}
                      label={item.feature}
                      valueLabel={`${item.margin_contribution >= 0 ? "+" : ""}${item.margin_contribution.toFixed(3)}`}
                      fraction={Math.abs(item.margin_contribution) / maxAbsShap}
                      tone={item.margin_contribution >= 0 ? "danger" : "ok"}
                    />
                  ))}
                </div>
                <TableScroll label="Classical feature contributions">
                  <DataTable
                    headers={["Feature", "Margin contribution"]}
                    rows={result.evidence.shap.map((item) => [
                      item.feature,
                      `${item.margin_contribution >= 0 ? "+" : ""}${item.margin_contribution.toFixed(3)}`,
                    ])}
                  />
                </TableScroll>
              </div>
            ) : (
              <p className="muted text-xs m-0">Feature contributions are unavailable for this trace.</p>
            )}
          </div>

          {supportingMatches.length > 0 && (
            <div className="space-y-3">
              <div>
                <h2 className="font-mono text-[11px] font-normal uppercase tracking-[0.16em] text-ink m-0 mb-1">
                  Nearest QSVM support matches
                </h2>
                <p className="muted text-xs m-0">
                  Similarity only. Individual transaction values are withheld.
                </p>
              </div>
              <div className="space-y-2 border border-rule bg-elevated p-3">
                {supportingMatches.map((value, index) => (
                  <MeterBar
                    key={index}
                    label={`Support vector #${index + 1}`}
                    valueLabel={percent.format(value)}
                    fraction={value}
                    tone="accent"
                  />
                ))}
              </div>
              <TableScroll label="Nearest QSVM support matches">
                <DataTable
                  headers={["Match rank", "Similarity"]}
                  rows={supportingMatches.map((value, index) => [index + 1, percent.format(value)])}
                />
              </TableScroll>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
