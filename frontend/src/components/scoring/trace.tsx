import Link from "next/link";
import { DataTable } from "@/components/charts/charts";
import type { ScoreResponse } from "@/lib/api";
import { percent } from "@/lib/format";

export function ScoreTrace({ result }: { result: ScoreResponse }) {
  const routes = {
    classical_only: "Classical only",
    quantum_rescored: "Quantum re-scored",
    classical_fallback: "Classical fallback",
  };
  const reason = result.fallback_reason === "quantum_timeout" ? "Quantum stage timed out."
    : result.fallback_reason === "quantum_unavailable" ? "Quantum score was unavailable." : null;
  const supportingMatches = result.evidence?.support_similarities ?? [];
  return (
    <>
      <h2>Scoring trace</h2>
      <p><strong>{result.decision === "review" ? "Send to review" : "Clear"}</strong>
        {" · "}{percent.format(result.final_score)} score
        {result.threshold === null ? " · Review disabled for this route" : ` and ${percent.format(result.threshold)} threshold`}
      </p>
      <dl className="trace-meta">
        <div><dt>Mode</dt><dd>{result.mode === "live" ? "Live scoring" : "Sample demo"}</dd></div>
        <div><dt>Bundle</dt><dd>{result.bundle_id}</dd></div>
        <div><dt>Route</dt><dd>{routes[result.route]}</dd></div>
      </dl>
      {result.route === "quantum_rescored" && result.classical_decision && <div className="notice notice-live">
        <strong>{result.classical_decision === result.decision ? "Review recommendation stayed the same" : "Review recommendation changed"}</strong>
        <span>XGBoost alone would {result.classical_decision === "review" ? "send to review" : "clear"} this case.</span>
      </div>}
      {reason && <p className="run-guidance">{reason} Applied the classical threshold.</p>}
      <ol className="trace">
        {result.stages.map(stage => (
          <li key={stage.name} data-invoked={stage.invoked}>
            <strong>{stage.name}</strong>{" "}
            <span>{!stage.invoked ? "Skipped" : stage.score == null ? "Unavailable" : percent.format(stage.score)}</span>
            {stage.latency_ms != null && <span> · {stage.latency_ms.toFixed(2)} ms</span>}
            <p className="muted">{stage.notes}</p>
          </li>
        ))}
      </ol>
      {result.mode === "live" && result.route === "quantum_rescored" && <p className="run-guidance">
        <Link href="/diagnostics" className="underline">Inspect the QSVM circuit diagnostics</Link>
      </p>}
      {result.mode === "live" && <>
        <h2>Classical feature contributions</h2>
        {result.evidence?.shap?.length ? <>
          <p className="muted">Largest TreeSHAP contributions to the raw XGBoost margin, before calibration.</p>
          <DataTable headers={["Feature", "Margin contribution"]} rows={result.evidence.shap.map(item => [
            item.feature, `${item.margin_contribution >= 0 ? "+" : ""}${item.margin_contribution.toFixed(3)}`,
          ])} />
        </> : <p className="muted">Feature contributions are unavailable for this trace.</p>}
        {supportingMatches.length > 0 && <>
          <h2>Nearest QSVM support matches</h2>
          <p className="muted">Similarity only. Individual transaction values are withheld.</p>
          <DataTable headers={["Match rank", "Similarity"]} rows={supportingMatches.map(
            (value, index) => [index + 1, percent.format(value)],
          )} />
        </>}
      </>}
    </>
  );
}
