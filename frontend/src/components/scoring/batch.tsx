"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ScoreTrace } from "@/components/scoring/trace";
import { maxBatchRows, maxCsvSize, parseTransactions } from "@/components/scoring/transaction-csv";
import { Card } from "@/components/ui/card";
import { score, type PublishedRun, type ScoreResponse } from "@/lib/api";
import { percent } from "@/lib/format";

type ScoredRow = { line: number; result: ScoreResponse };

export function BatchReview({ run }: { run: PublishedRun }) {
  const [csv, setCsv] = useState("");
  const [results, setResults] = useState<ScoredRow[]>([]);
  const [expected, setExpected] = useState(0);
  const [selected, setSelected] = useState<ScoredRow>();
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const detail = useRef<HTMLDivElement>(null);

  useEffect(() => { if (selected) detail.current?.focus(); }, [selected]);

  async function scoreBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSelected(undefined);
    setResults([]);
    setExpected(0);
    let currentLine: number | undefined;
    try {
      const rows = parseTransactions(csv, run.feature_names);
      setExpected(rows.length);
      for (const { line, transaction } of rows) {
        currentLine = line;
        const result = await score({ mode: "live", feature_schema_id: run.feature_schema_id, transaction, explain: true });
        if (result.bundle_id !== run.run_id || result.policy_id !== run.policy_id) {
          throw new Error("The active model changed. Refresh the page before starting another batch.");
        }
        setResults(previous => [...previous, { line, result }]);
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Batch scoring failed.";
      setError(currentLine === undefined ? message : `Stopped on CSV line ${currentLine}. ${message}`);
    } finally {
      setBusy(false);
    }
  }

  const flagged = results.filter(({ result }) => result.decision === "review");
  const visible = onlyFlagged ? flagged : results;

  return <>
    <Card>
      <h2>Score a transaction CSV</h2>
      <p className="muted">Upload or paste up to {maxBatchRows} transactions with columns V1 through V28 and Amount. Extra columns such as Class and Time are ignored.</p>
      <form onSubmit={scoreBatch}>
        <label className="run-guidance">Choose CSV file
          <input type="file" accept=".csv,text/csv" disabled={busy || reading} onChange={async event => {
            const file = event.target.files?.[0];
            if (!file) return;
            setError("");
            setCsv("");
            if (file.size > maxCsvSize) { setError("Use a CSV under 256 KB."); return; }
            setReading(true);
            try { setCsv(await file.text()); }
            catch { setError("Could not read the selected CSV."); }
            finally { setReading(false); }
          }} />
        </label>
        <label>CSV contents
          <textarea required disabled={busy || reading} rows={5} value={csv}
            spellCheck={false} onChange={event => setCsv(event.target.value)} />
        </label>
        <div className="actions"><button className="primary" disabled={busy || reading} type="submit">Score batch</button></div>
      </form>
      {busy && <p role="status" className="run-guidance">Scored {results.length} of {expected} transactions…</p>}
      {error && <p role="alert" className="run-guidance">{error}</p>}
    </Card>
    {results.length > 0 && <Card>
      <h2>Review queue</h2>
      <p className="run-meta"><span>{results[0].result.bundle_id}</span><span><strong>{results.length}</strong> scored</span><span><strong>{flagged.length}</strong> flagged</span>
        <span><strong>{results.filter(({ result }) => result.route === "quantum_rescored").length}</strong> QSVM re-scored</span></p>
      <label className="actions"><input type="checkbox" checked={onlyFlagged} onChange={event => setOnlyFlagged(event.target.checked)} /> Flagged cases only</label>
      {visible.length === 0 ? <p className="run-guidance">No flagged cases in the scored rows.</p> : <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">CSV line</th><th scope="col">Risk score</th><th scope="col">Decision</th><th scope="col">Trace</th></tr></thead>
          <tbody>{visible.map(row => <tr key={row.line}>
            <td>{row.line}</td><td>{percent.format(row.result.final_score)}</td>
            <td>{row.result.decision === "review" ? "Send to review" : "Clear"}</td>
            <td><button type="button" className="secondary" aria-label={`Inspect CSV line ${row.line}`}
              aria-pressed={selected?.line === row.line} onClick={() => setSelected(row)}>Inspect</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </Card>}
    {selected && <Card><div ref={detail} tabIndex={-1} aria-label={`Scoring trace for CSV line ${selected.line}`}>
      <p className="muted">CSV line {selected.line}</p><ScoreTrace result={selected.result} />
    </div></Card>}
  </>;
}
