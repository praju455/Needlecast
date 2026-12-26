"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BatchVerdicts, InspectedVerdict } from "@/components/assistant/verdict";
import { KpiStrip } from "@/components/dashboard/primitives";
import { demoCases, demoPolicyId, demoTransaction } from "@/components/scoring/demo-cases";
import { ScoreTrace } from "@/components/scoring/trace";
import { maxBatchRows, maxCsvSize, parseTransactions } from "@/components/scoring/transaction-csv";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableScroll,
} from "@/components/ui/table";
import { recordScore, timedScore } from "@/lib/activity";
import type { PublishedRun, ScoreResponse } from "@/lib/api";
import { count, percent } from "@/lib/format";

type ScoredRow = { line: number; transaction: Record<string, number>; result: ScoreResponse };

export function BatchReview({ run }: { run: PublishedRun }) {
  const [csv, setCsv] = useState("");
  const [results, setResults] = useState<ScoredRow[]>([]);
  const [expected, setExpected] = useState(0);
  const [selected, setSelected] = useState<ScoredRow>();
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [error, setError] = useState("");
  const [caseError, setCaseError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const detail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selected) detail.current?.focus();
  }, [selected]);

  async function scoreBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setCaseError("");
    setSelected(undefined);
    setResults([]);
    setExpected(0);
    let currentLine: number | undefined;
    try {
      const rows = parseTransactions(csv, run.feature_names);
      setExpected(rows.length);
      for (const { line, transaction } of rows) {
        currentLine = line;
        const { result, responseMs } = await timedScore({
          mode: "live",
          feature_schema_id: run.feature_schema_id,
          transaction,
          explain: true,
        });
        if (result.bundle_id !== run.run_id || result.policy_id !== run.policy_id) {
          throw new Error("The active model changed. Refresh the page before starting another batch.");
        }
        setResults((previous) => [...previous, { line, transaction, result }]);
        const problem = recordScore({ transaction, result, origin: `Batch CSV line ${line}`, responseMs });
        if (problem) setCaseError(problem);
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Batch scoring failed.";
      setError(currentLine === undefined ? message : `Stopped on CSV line ${currentLine}. ${message}`);
    } finally {
      setBusy(false);
    }
  }

  const flagged = results.filter(({ result }) => result.decision === "review");
  const rescored = results.filter(({ result }) => result.route === "quantum_rescored");
  const cleared = results.length - flagged.length;
  const visible = onlyFlagged ? flagged : results;
  const showDemoBatch = run.quantum_routing_enabled && run.policy_id === demoPolicyId;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Score a transaction CSV</CardTitle>
            <CardDescription className="mt-1">
              Upload or paste up to {maxBatchRows} transactions with columns V1 through V28 and
              Amount. Extra columns such as Class and Time are ignored.
            </CardDescription>
          </div>
        </CardHeader>
        <form onSubmit={scoreBatch} className="space-y-4">
          <label className="run-guidance">
            Choose CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy || reading}
              className="mt-1 text-xs text-muted file:mr-3 file:border file:border-rule-strong file:bg-elevated file:px-3 file:py-1.5 file:font-mono file:text-xs file:text-ink"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setError("");
                setCsv("");
                if (file.size > maxCsvSize) {
                  setError("Use a CSV under 256 KB.");
                  return;
                }
                setReading(true);
                try {
                  setCsv(await file.text());
                } catch {
                  setError("Could not read the selected CSV.");
                } finally {
                  setReading(false);
                }
              }}
            />
          </label>
          <label>
            CSV contents
            <textarea
              required
              disabled={busy || reading}
              rows={5}
              value={csv}
              spellCheck={false}
              onChange={(event) => setCsv(event.target.value)}
            />
          </label>
          <div className="actions">
            <Button variant="primary" ticks disabled={busy || reading} type="submit">
              Score batch
            </Button>
            {showDemoBatch && (
              <Button
                variant="secondary"
                disabled={busy || reading}
                type="button"
                onClick={() => {
                  const columns = run.feature_names;
                  const rows = demoCases.map(({ features }) => {
                    const transaction: Record<string, number> = demoTransaction(features);
                    return columns.map((name) => transaction[name]).join(",");
                  });
                  setError("");
                  setCsv([columns.join(","), ...rows].join("\n"));
                }}
              >
                Load demo CSV
              </Button>
            )}
          </div>
        </form>
        {busy && (
          <p role="status" className="run-guidance font-mono text-xs text-muted">
            Scored {results.length} of {expected} transactions…
          </p>
        )}
        {caseError && (
          <p role="alert" className="run-guidance text-xs font-medium text-danger">
            Some flagged rows were not added to the case queue. {caseError}
          </p>
        )}
        {error && (
          <p role="alert" className="run-guidance text-xs font-medium text-danger">
            {error}
          </p>
        )}
      </Card>

      {results.length > 0 && (
        <>
          <KpiStrip
            columns={4}
            items={[
              {
                label: "Scored rows",
                value: count.format(results.length),
                hint: `Bundle ${results[0].result.bundle_id}`,
              },
              {
                label: "Flagged for review",
                value: count.format(flagged.length),
                hint: `${percent.format(flagged.length / results.length)} of batch`,
              },
              {
                label: "Cleared automatically",
                value: count.format(cleared),
                hint: "Below policy review threshold",
              },
              {
                label: "QSVM re-scored",
                value: count.format(rescored.length),
                accent: true,
                hint: "Entered Stage 2 uncertainty band",
              },
            ]}
          />

          <BatchVerdicts
            complete={!busy}
            items={results.map(({ line, transaction, result }) => ({
              ref: `Line ${line}`, amount: transaction.Amount, transaction, result,
            }))}
          />

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Review queue</CardTitle>
                  <p className="run-meta mt-2 mb-0 text-xs text-muted">
                    <span className="font-mono text-ink">{results[0].result.bundle_id}</span>
                    <span>
                      <strong className="text-ink">{results.length}</strong> scored
                    </span>
                    <span>
                      <strong className="text-ink">{flagged.length}</strong> flagged
                    </span>
                    <span>
                      <strong className="text-ink">{rescored.length}</strong> QSVM re-scored
                    </span>
                  </p>
                </div>
                {flagged.length > 0 && (
                  <Link href="/cases" className="text-xs text-accent underline underline-offset-4">
                    Open flagged cases in the queue →
                  </Link>
                )}
              </CardHeader>

              <label
                style={{ display: "inline-flex" }}
                className="mb-3 flex-row items-center gap-2 text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={onlyFlagged}
                  onChange={(event) => setOnlyFlagged(event.target.checked)}
                />
                <span>Flagged cases only</span>
              </label>

              {visible.length === 0 ? (
                <p className="run-guidance text-sm text-muted">No flagged cases in the scored rows.</p>
              ) : (
                <TableScroll label="Batch review queue">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>CSV line</TableHead>
                        <TableHead>Risk score</TableHead>
                        <TableHead>Decision</TableHead>
                        <TableHead>Trace</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.map((row) => (
                        <TableRow key={row.line}>
                          <TableCell className="font-mono">{row.line}</TableCell>
                          <TableCell className="font-mono">
                            {percent.format(row.result.final_score)}
                          </TableCell>
                          <TableCell>
                            <Badge tone={row.result.decision === "review" ? "danger" : "ok"}>
                              {row.result.decision === "review" ? "Send to review" : "Clear"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              aria-label={`Inspect CSV line ${row.line}`}
                              aria-pressed={selected?.line === row.line}
                              onClick={() => setSelected(row)}
                            >
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableScroll>
              )}
            </Card>

            {selected && (
              <Card>
                <div
                  ref={detail}
                  tabIndex={-1}
                  aria-label={`Scoring trace for CSV line ${selected.line}`}
                  className="outline-none"
                >
                  <p className="muted font-mono text-xs mb-3">CSV line {selected.line}</p>
                  <InspectedVerdict
                    item={{ ref: `Line ${selected.line}`, amount: selected.transaction.Amount, result: selected.result }}
                  />
                  <ScoreTrace result={selected.result} />
                </div>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}
