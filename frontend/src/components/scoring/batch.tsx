"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { BatchVerdicts, InspectedVerdict } from "@/components/assistant/verdict";
import { KpiStrip } from "@/components/dashboard/primitives";
import { demoCases, demoPolicyId, demoTransaction } from "@/components/scoring/demo-cases";
import { detectKind, matchColumns, readTable, type FileKind } from "@/components/scoring/schema-match";
import { ScoreTrace } from "@/components/scoring/trace";
import { maxBatchRows, maxCsvSize } from "@/components/scoring/transaction-csv";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/forms";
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
import { explainIeee, identifyFile, scoreIeee, scoreUlb, type PublishedRun, type ScoreResponse } from "@/lib/api";
import { count, percent } from "@/lib/format";
import type { components } from "@/lib/types/api";

type Schemas = components["schemas"];
type UploadResponse = Schemas["IeeeResponse"];
type UploadResult = Schemas["IeeeResult"];

const maxFileSize = maxCsvSize * 4;
const ulbFeatures = [...Array.from({ length: 28 }, (_, i) => `V${i + 1}`), "Amount"];
const ieeeAmount = "TransactionAmt";
const blankWords = new Set(["", "na", "n/a", "nan", "null", "none", "?"]);
const isBlank = (value: string) => blankWords.has((value ?? "").trim().toLowerCase());
const shownGapRows = 10;

const kindLabels: Record<FileKind, string> = {
  ulb: "ULB card transactions",
  ieee: "IEEE-CIS transactions",
  "ieee-identity": "IEEE-CIS identity records",
  paysim: "PaySim mobile money",
  unknown: "Unrecognized file",
};

/** One CSV line, whichever model scored it. */
type Row = {
  line: number;
  ref: string;
  amount?: number;
  transaction?: Record<string, number>;
  /** Missing while the row has too little information to score. */
  result?: ScoreResponse;
  /** Present when the upload model scored the row, and carries its gaps. */
  upload?: UploadResult;
};

/**
 * The upload models return one score per row rather than a cascade trace, so wrap each
 * row in the same response shape. The verdict, summary and trace views then work for
 * IEEE-CIS and for incomplete ULB files, not only for the published cascade.
 */
function asTrace(item: UploadResult, line: number, response: UploadResponse, stamp: number): ScoreResponse {
  const score = item.score ?? 0;
  const decision = item.decision ?? (score >= response.threshold ? "review" : "clear");
  return {
    schema_version: "1",
    mode: "live",
    disclaimer: null,
    request_id: `upload-${stamp}-${line}`,
    bundle_id: response.model_id,
    policy_id: `${response.model_id}-upload`,
    classical: { model_id: response.model_id, score, elapsed_ms: null },
    quantum: null,
    final_score: score,
    threshold: response.threshold,
    decision,
    classical_decision: decision,
    route: "classical_only",
    fallback_reason: null,
    evidence: {
      classical: [],
      quantum: [],
      shap: (item.drivers ?? []).map((driver) => ({
        feature: driver.column,
        margin_contribution: driver.contribution,
      })),
      support_similarities: [],
    },
    stages: [
      {
        name: "Classical screen",
        invoked: true,
        score,
        latency_ms: null,
        notes: `${response.model_id} upload model, calibrated probability.`,
      },
      {
        name: "Quantum re-score",
        invoked: false,
        score: null,
        latency_ms: null,
        notes: "Upload scoring runs the classical model. Publish a ULB run for the QSVM cascade.",
      },
    ],
  };
}

/**
 * Score a CSV of any supported dataset and review the whole batch: totals, a written
 * summary, a verdict per transaction, the analyst chat and the review queue. A file with
 * gaps is scored on what it has, asks for the values that matter, and is scored again.
 */
export function BatchReview({ run }: { run?: PublishedRun }) {
  const [csv, setCsv] = useState("");
  const [amountColumn, setAmountColumn] = useState("");
  const [fills, setFills] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Row[]>([]);
  const [expected, setExpected] = useState(0);
  const [upload, setUpload] = useState<UploadResponse>();
  const [explanation, setExplanation] = useState<Schemas["Explanation"]>();
  const [explaining, setExplaining] = useState(false);
  const [advice, setAdvice] = useState<Schemas["IdentifyResponse"]>();
  const [selected, setSelected] = useState<Row>();
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [error, setError] = useState("");
  const [caseError, setCaseError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const detail = useRef<HTMLDivElement>(null);

  const table = useMemo(() => (csv.length > maxFileSize ? undefined : readTable(csv)), [csv]);
  const kind = useMemo(() => (table ? detectKind(table.header, ulbFeatures) : undefined), [table]);
  const columns = useMemo(
    () => (table && kind === "ulb" ? matchColumns(table.header, ulbFeatures, amountColumn) : {}),
    [table, kind, amountColumn],
  );
  const scorable = kind === "ieee" || kind === "ulb";
  const amountName = kind === "ulb" ? "Amount" : ieeeAmount;
  const detected = kind === "ulb"
    ? (columns.Amount === undefined ? "" : table?.header[columns.Amount] ?? "")
    : table?.header.includes(ieeeAmount) ? ieeeAmount : "";
  const amountSource = amountColumn || detected;
  const amountIndex = table && amountSource ? table.header.indexOf(amountSource) : -1;

  useEffect(() => {
    if (selected) detail.current?.focus();
  }, [selected]);

  function replaceCsv(text: string) {
    setCsv(text);
    setError("");
    setAmountColumn("");
    setFills({});
    setRows([]);
    setUpload(undefined);
    setAdvice(undefined);
    setExplanation(undefined);
    setSelected(undefined);
  }

  /**
   * Every published feature as a finite number, or null when the file still has a gap.
   * Values typed into the fill panel count, so a repaired ULB file reaches the cascade.
   */
  function cascadeRows() {
    if (!run || !table || kind !== "ulb") return null;
    const mapped = matchColumns(table.header, run.feature_names, amountColumn);
    if (run.feature_names.some((name) => mapped[name] === undefined)) return null;
    const out: { line: number; transaction: Record<string, number> }[] = [];
    for (const { line, values } of table.rows) {
      const transaction: Record<string, number> = {};
      for (const name of run.feature_names) {
        const raw = values[mapped[name]] ?? "";
        const text = isBlank(raw) ? (fills[`${line}:${name}`] ?? "").trim() : raw.trim();
        const value = Number(text);
        if (text === "" || !Number.isFinite(value)) return null;
        transaction[name] = value;
      }
      if (transaction.Amount < 0) return null;
      out.push({ line, transaction });
    }
    return out;
  }

  /** The published cascade, so the QSVM can take a second look at a borderline row. */
  async function scoreCascade(items: { line: number; transaction: Record<string, number> }[]) {
    setExpected(items.length);
    let currentLine: number | undefined;
    try {
      for (const { line, transaction } of items) {
        currentLine = line;
        const { result, responseMs } = await timedScore({
          mode: "live",
          feature_schema_id: run!.feature_schema_id,
          transaction,
          explain: true,
        });
        if (result.bundle_id !== run!.run_id || result.policy_id !== run!.policy_id) {
          throw new Error("The active model changed. Refresh the page before starting another batch.");
        }
        setRows((previous) => [
          ...previous,
          { line, ref: `Line ${line}`, amount: transaction.Amount, transaction, result },
        ]);
        const problem = recordScore({ transaction, result, origin: `Batch CSV line ${line}`, responseMs });
        if (problem) setCaseError(problem);
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Batch scoring failed.";
      setError(currentLine === undefined ? message : `Stopped on CSV line ${currentLine}. ${message}`);
    }
  }

  /** The dataset's upload model, which scores what a row has and names the gaps that remain. */
  async function scoreUpload(stamp: number) {
    const names = table!.header.map(
      (name, index) => ulbFeatures.find((feature) => columns[feature] === index) ?? name,
    );
    let filled = 0;
    const payload = table!.rows.map(({ line, values }) => {
      const row: Record<string, string> = Object.fromEntries(
        names.map((name, index) => [name, isBlank(values[index]) ? "" : values[index]]),
      );
      const raw = amountIndex >= 0 ? values[amountIndex] ?? "" : "";
      row[amountName] = isBlank(raw) ? "" : raw;
      // A value from the file always wins. Typed values only fill gaps.
      for (const [key, value] of Object.entries(fills)) {
        const at = Number(key.slice(0, key.indexOf(":")));
        const column = key.slice(key.indexOf(":") + 1);
        if (at === line && value.trim() && !row[column]) {
          row[column] = value.trim();
          filled += 1;
        }
      }
      return row;
    });
    setExpected(payload.length);
    const response = await (kind === "ulb" ? scoreUlb : scoreIeee)(payload);
    setUpload(response);
    setRows(
      response.results.map((item) => {
        const source = table!.rows[item.row - 1];
        const line = source?.line ?? item.row;
        const amount = amountIndex >= 0 ? Number(source?.values[amountIndex] ?? "") : Number.NaN;
        return {
          line,
          ref: `Line ${line}`,
          amount: Number.isFinite(amount) && amount >= 0 ? amount : undefined,
          upload: item,
          result: item.score == null ? undefined : asTrace(item, line, response, stamp),
        };
      }),
    );
    setExplaining(true);
    try {
      setExplanation(
        await explainIeee({ result: response, lines: table!.rows.map(({ line }) => line), filled }),
      );
    } catch {
      setError("Scored, but the explanation could not be loaded.");
    } finally {
      setExplaining(false);
    }
  }

  async function scoreBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!table) {
      setError("Add a CSV with a header row, data rows and matching column counts.");
      return;
    }
    if (table.rows.length > maxBatchRows) {
      setError(`Use at most ${maxBatchRows} transactions.`);
      return;
    }
    if (!scorable) {
      setError("No model was trained on these columns, so this file will not be scored.");
      return;
    }
    if (!amountSource) {
      setError(`Choose the column that holds ${amountName}.`);
      return;
    }
    setBusy(true);
    setError("");
    setCaseError("");
    setSelected(undefined);
    setRows([]);
    setUpload(undefined);
    setExplanation(undefined);
    setExpected(0);
    try {
      const complete = cascadeRows();
      if (complete) await scoreCascade(complete);
      else await scoreUpload(Date.now());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Batch scoring failed.");
    } finally {
      setBusy(false);
    }
  }

  const scored = rows.filter((row) => row.result);
  const flagged = scored.filter((row) => row.result!.decision === "review");
  const rescored = scored.filter((row) => row.result!.route === "quantum_rescored");
  const cascade = scored.some((row) => row.transaction);
  const gaps = rows
    .filter((row) => row.upload?.blank?.length)
    .sort((a, b) => Number(b.upload!.status === "not_enough") - Number(a.upload!.status === "not_enough"));
  // Rows that could not be scored need their values first. The rest are optional.
  const required = gaps.filter((row) => row.upload!.status === "not_enough");
  const optional = gaps.filter((row) => row.upload!.status !== "not_enough");
  const gapFields = (row: Row) => (
    <fieldset key={row.line} className="section-card">
      <legend>
        Line {row.line}
        {row.upload!.status === "not_enough" && " · not scored yet"}
      </legend>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {row.upload!.blank!.map((column) => (
          <label key={column}>
            {column}
            <Input
              aria-label={`${column} for line ${row.line}`}
              value={fills[`${row.line}:${column}`] ?? ""}
              onChange={(event) =>
                setFills((previous) => ({ ...previous, [`${row.line}:${column}`]: event.target.value }))
              }
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
  const waiting = rows.filter((row) => !row.result).length;
  const visible = onlyFlagged ? flagged : rows;
  const showDemoBatch = run?.quantum_routing_enabled && run.policy_id === demoPolicyId;
  const filledAny = gaps.some((row) => row.upload!.blank!.some((column) => (fills[`${row.line}:${column}`] ?? "").trim()));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Score a transaction CSV</CardTitle>
            <CardDescription className="mt-1">
              Upload or paste up to {maxBatchRows} rows of ULB or IEEE-CIS transactions. Needlecast
              works out which dataset it is and uses the model trained for it. A complete ULB file
              runs through the published cascade; anything with gaps is scored on what it has and
              asks for the values that would change the answer.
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
                if (file.size > maxFileSize) {
                  setError("Use a CSV under 1 MB.");
                  return;
                }
                setReading(true);
                try {
                  replaceCsv(await file.text());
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
              onChange={(event) => replaceCsv(event.target.value)}
            />
          </label>

          {table && kind && (
            <p className="run-guidance m-0 text-xs">
              <Badge tone={kind === "unknown" ? "warn" : "info"}>{kindLabels[kind]}</Badge>{" "}
              {count.format(table.rows.length)} rows, {count.format(table.header.length)} columns
              {scorable && run && kind === "ulb" && (
                <> · {cascadeRows() ? "ready for the published cascade" : "incomplete, the upload model will score it"}</>
              )}
            </p>
          )}
          {kind === "ieee-identity" && (
            <p className="run-guidance m-0 text-xs">
              Identity records cannot be scored alone. Upload the transaction file.
            </p>
          )}
          {kind === "paysim" && (
            <p className="run-guidance m-0 text-xs">No PaySim model is served yet, so this file will not be scored.</p>
          )}

          {scorable && !detected && (
            <label className="text-xs">
              Column that holds {amountName}
              <Select value={amountColumn} onChange={(event) => setAmountColumn(event.target.value)}>
                <option value="">Choose a column</option>
                {table!.header.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </Select>
            </label>
          )}

          <div className="actions">
            <Button variant="primary" disabled={busy || reading || !scorable} type="submit">
              Score batch
            </Button>
            {showDemoBatch && (
              <Button
                variant="secondary"
                disabled={busy || reading}
                type="button"
                onClick={() => {
                  const names = run!.feature_names;
                  const lines = demoCases.map(({ features }) => {
                    const transaction: Record<string, number> = demoTransaction(features);
                    return names.map((name) => transaction[name]).join(",");
                  });
                  replaceCsv([names.join(","), ...lines].join("\n"));
                }}
              >
                Load demo CSV
              </Button>
            )}
          </div>
        </form>

        {kind === "unknown" && table && (
          <div className="run-guidance space-y-2 text-xs">
            <p className="m-0">No model was trained on these columns, so this file will not be scored.</p>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void (async () => {
                  setError("");
                  try {
                    setAdvice(await identifyFile(table.header.map((name) => name.slice(0, 64))));
                  } catch (failure) {
                    setError(failure instanceof Error ? failure.message : "The request failed.");
                  }
                })()
              }
            >
              Ask AI what this file is
            </Button>
            <p className="muted m-0">Only the column names are sent, never the rows.</p>
          </div>
        )}
        {advice && (
          <div role="status" className="run-guidance text-xs">
            <p className="m-0">
              <Badge tone={advice.source === "ai" ? "info" : "warn"}>
                {advice.source === "ai" ? `AI · ${advice.model}` : "Rules (no AI reply)"}
              </Badge>{" "}
              {advice.relation.replace("_", " ")}
            </p>
            <p className="mb-0">{advice.explanation}</p>
            {advice.amount_column && <p className="mb-0">Likely amount column: {advice.amount_column}</p>}
          </div>
        )}

        {busy && (
          <p role="status" className="run-guidance font-mono text-xs text-muted">
            Scored {count.format(rows.length)} of {count.format(expected)} transactions…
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

      {rows.length > 0 && (
        <>
          <KpiStrip
            columns={4}
            items={[
              {
                label: "Scored rows",
                value: count.format(scored.length),
                hint: cascade ? `Bundle ${run?.run_id ?? ""}` : `Model ${upload?.model_id ?? ""}`,
              },
              {
                label: "Flagged for review",
                value: count.format(flagged.length),
                hint: scored.length ? `${percent.format(flagged.length / scored.length)} of batch` : "Nothing scored yet",
              },
              {
                label: "Cleared automatically",
                value: count.format(scored.length - flagged.length),
                hint: "Below policy review threshold",
              },
              cascade
                ? {
                    label: "QSVM re-scored",
                    value: count.format(rescored.length),
                    accent: true,
                    hint: "Entered Stage 2 uncertainty band",
                  }
                : {
                    label: "Rows needing values",
                    value: count.format(waiting),
                    accent: waiting > 0,
                    hint: waiting ? "Fill the gaps below and score again" : "Every row had enough to score",
                  },
            ]}
          />

          {upload && (
            <Card className="space-y-3">
              <p className="m-0 text-xs">
                Model {upload.model_id}, XGBoost only. Review threshold {percent.format(upload.threshold)}.
                Your columns carry {percent.format(upload.column_coverage)} of what the model relies on; at
                least {percent.format(upload.required_coverage)} is needed.
                {upload.column_coverage < upload.required_coverage &&
                  ` Add these columns: ${upload.missing_columns.join(", ")}.`}
              </p>
              {(explaining || explanation) && (
                <div role="status" className="text-xs">
                  {explanation ? (
                    <>
                      <p className="m-0">
                        <Badge tone={explanation.source === "ai" ? "info" : "warn"}>
                          {explanation.source === "ai" ? `AI · ${explanation.model}` : "Rules (no AI reply)"}
                        </Badge>{" "}
                        What these numbers mean
                      </p>
                      <p className="mb-0">{explanation.overview}</p>
                    </>
                  ) : (
                    <p className="muted m-0">Writing the explanation…</p>
                  )}
                  <p className="muted mb-0">
                    The AI receives scores, line numbers and column names, never your row values.
                  </p>
                </div>
              )}
            </Card>
          )}

          {gaps.length > 0 && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Fill missing values</CardTitle>
                  <CardDescription className="mt-1">
                    The gaps that would change each answer. Enter only values you know, leave the rest
                    blank, then score again. Once a ULB row is complete it goes through the published
                    cascade instead of the upload model.
                  </CardDescription>
                </div>
              </CardHeader>
              <div className="space-y-3 text-xs">
                {required.slice(0, shownGapRows).map(gapFields)}
                {optional.length > 0 && (
                  <details open={required.length === 0}>
                    <summary className="cursor-pointer text-muted">
                      {required.length === 0 ? "Optional" : "Optional, for rows that were already scored"}:{" "}
                      {optional.length} row{optional.length === 1 ? "" : "s"} could be sharper with more values
                    </summary>
                    <div className="mt-3 space-y-3">{optional.slice(0, shownGapRows).map(gapFields)}</div>
                  </details>
                )}
                {gaps.length > shownGapRows * 2 && (
                  <p className="m-0">Some rows have more gaps than are listed. Fill those in the file.</p>
                )}
                <Button
                  variant="primary"
                  disabled={busy || !filledAny}
                  onClick={() => void scoreBatch({ preventDefault() {} } as FormEvent<HTMLFormElement>)}
                >
                  Score again with these values
                </Button>
              </div>
            </Card>
          )}

          {scored.length > 0 && (
            <BatchVerdicts
              complete={!busy && !explaining}
              items={scored.map((row) => ({
                ref: row.ref,
                amount: row.amount,
                transaction: row.transaction,
                result: row.result!,
              }))}
            />
          )}

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Review queue</CardTitle>
                  <p className="run-meta mt-2 mb-0 text-xs text-muted">
                    <span className="font-mono text-ink">{cascade ? run?.run_id : upload?.model_id}</span>
                    <span>
                      <strong className="text-ink">{count.format(scored.length)}</strong> scored
                    </span>
                    <span>
                      <strong className="text-ink">{count.format(flagged.length)}</strong> flagged
                    </span>
                    <span>
                      <strong className="text-ink">{count.format(cascade ? rescored.length : waiting)}</strong>{" "}
                      {cascade ? "QSVM re-scored" : "need values"}
                    </span>
                  </p>
                </div>
                {flagged.length > 0 && cascade && (
                  <Link href="/cases" className="text-xs text-accent underline underline-offset-4">
                    Open flagged cases in the queue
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
                        <TableHead>Raised by</TableHead>
                        <TableHead>Trace</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.map((row) => (
                        <TableRow key={row.line}>
                          <TableCell className="font-mono">{row.line}</TableCell>
                          <TableCell className="font-mono">
                            {row.result ? percent.format(row.result.final_score) : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              tone={!row.result ? "warn" : row.result.decision === "review" ? "danger" : "ok"}
                            >
                              {!row.result
                                ? "Not enough information"
                                : row.result.decision === "review"
                                  ? "Send to review"
                                  : "Clear"}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.upload?.drivers?.length
                              ? row.upload.drivers.map((driver) => driver.column).join(", ")
                              : row.result?.evidence?.shap?.length
                                ? row.result.evidence.shap.slice(0, 3).map((item) => item.feature).join(", ")
                                : "—"}
                          </TableCell>
                          <TableCell>
                            {row.result ? (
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
                            ) : (
                              <span className="muted text-xs">Fill its gaps</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableScroll>
              )}
            </Card>

            {selected?.result && (
              <Card>
                <div
                  ref={detail}
                  tabIndex={-1}
                  aria-label={`Scoring trace for CSV line ${selected.line}`}
                  className="outline-none"
                >
                  <p className="muted font-mono text-xs mb-3">CSV line {selected.line}</p>
                  <InspectedVerdict
                    item={{ ref: selected.ref, amount: selected.amount, result: selected.result }}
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
