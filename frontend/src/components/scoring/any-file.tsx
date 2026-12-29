"use client";

import { useState } from "react";

import { TransactionCard } from "@/components/brand/transaction-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/forms";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { explainIeee, identifyFile, scoreIeee, scoreUlb } from "@/lib/api";
import type { components } from "@/lib/types/api";
import { percent } from "@/lib/format";
import { detectKind, matchColumns, readTable, type FileKind, type Table as Csv } from "./schema-match";
import { maxBatchRows, maxCsvSize } from "./transaction-csv";

type Schemas = components["schemas"];
const maxSize = maxCsvSize * 4;
const ulbFeatures = [...Array.from({ length: 28 }, (_, i) => `V${i + 1}`), "Amount"];
const amountColumnName = "TransactionAmt";
const kindLabels: Record<FileKind, string> = {
  ulb: "ULB card transactions",
  ieee: "IEEE-CIS transactions",
  "ieee-identity": "IEEE-CIS identity records",
  paysim: "PaySim mobile money",
  unknown: "Unrecognized file",
};

const blankWords = new Set(["", "na", "n/a", "nan", "null", "none", "?"]);
const isBlank = (value: string) => blankWords.has(value.trim().toLowerCase());
const shownRows = 10;

/** Route a file to the model trained for it, with credit-card animation for every scored row. */
export function AnyFile() {
  const [table, setTable] = useState<Csv>();
  const [amountColumn, setAmountColumn] = useState("");
  const [fills, setFills] = useState<Record<string, string>>({});
  const [explanation, setExplanation] = useState<Schemas["Explanation"]>();
  const [explaining, setExplaining] = useState(false);
  const [result, setResult] = useState<Schemas["IeeeResponse"]>();
  const [advice, setAdvice] = useState<Schemas["IdentifyResponse"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [inspectedRow, setInspectedRow] = useState<number | null>(null);
  const kind = table ? detectKind(table.header, ulbFeatures) : undefined;
  const columns = table && kind === "ulb" ? matchColumns(table.header, ulbFeatures, amountColumn) : {};
  const names = table?.header.map((name, i) => ulbFeatures.find((feature) => columns[feature] === i) ?? name) ?? [];
  const amountName = kind === "ulb" ? "Amount" : amountColumnName;
  const source = amountColumn || (kind === "ulb"
    ? table!.header[columns.Amount] ?? ""
    : table?.header.includes(amountColumnName) ? amountColumnName : "");
  const scorable = kind === "ieee" || kind === "ulb";
  const amountOf = (values: string[]) => values[table?.header.indexOf(source) ?? -1] ?? "";
  const fill = (line: number, column: string) => fills[`${line}:${column}`]?.trim() ?? "";
  const gaps = (result?.results ?? [])
    .map((row) => ({ ...row, line: table?.rows[row.row - 1]?.line ?? row.row }))
    .filter((row) => row.blank?.length)
    .sort((a, b) => Number(b.status === "not_enough") - Number(a.status === "not_enough"));

  async function load(file?: File) {
    setTable(undefined);
    setResult(undefined);
    setAdvice(undefined);
    setAmountColumn("");
    setFills({});
    setExplanation(undefined);
    setError("");
    setInspectedRow(null);
    if (!file) return;
    if (file.size > maxSize) return setError("Use a CSV under 1 MB.");
    const parsed = readTable(await file.text());
    if (!parsed) return setError("Could not read this CSV. Check for a header, data rows and matching column counts.");
    if (parsed.rows.length > maxBatchRows) return setError(`Use at most ${maxBatchRows} rows.`);
    setTable(parsed);
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function scoreRows() {
    let scored: Schemas["IeeeResponse"] | undefined;
    let filled = 0;
    setExplanation(undefined);
    setInspectedRow(null);
    await run(async () => {
      const rows = table!.rows.map(({ line, values }) => {
        const row: Record<string, string> = Object.fromEntries(
          names.map((name, i) => [name, isBlank(values[i]) ? "" : values[i]]),
        );
        row[amountName] = isBlank(amountOf(values)) ? "" : amountOf(values);
        for (const [key, value] of Object.entries(fills)) {
          const [at, column] = [Number(key.slice(0, key.indexOf(":"))), key.slice(key.indexOf(":") + 1)];
          if (at === line && value.trim() && !row[column]) {
            row[column] = value.trim();
            filled += 1;
          }
        }
        return row;
      });
      scored = await (kind === "ulb" ? scoreUlb : scoreIeee)(rows);
      setResult(scored);
    });
    if (!scored) return;
    setExplaining(true);
    try {
      setExplanation(await explainIeee({ result: scored, lines: table!.rows.map(({ line }) => line), filled }));
    } catch {
      setError("Scored, but the explanation could not be loaded.");
    } finally {
      setExplaining(false);
    }
  }

  /* Build a TransactionCard-compatible object from an upload result row */
  function cardPropsForRow(row: Schemas["IeeeResponse"]["results"][number], rowIndex: number) {
    const csvLine = table?.rows[rowIndex]?.line ?? rowIndex + 1;
    const scoreValue = row.score ?? 0;
    const decision = row.decision as "review" | "clear";
    const amountValue = (() => {
      const vals = table?.rows[rowIndex]?.values;
      if (!vals) return undefined;
      const raw = amountOf(vals);
      const n = Number(raw);
      return Number.isFinite(n) ? n : undefined;
    })();

    return {
      title: `${kind === "ulb" ? "ULB" : "IEEE-CIS"} upload scoring`,
      reference: `CSV line ${csvLine}`,
      note: row.status === "not_enough" ? "Insufficient data" : undefined,
      amount: amountValue,
      source: `${kind === "ulb" ? "ULB" : "IEEE"} model · XGBoost`,
      classicalScore: scoreValue,
      bandStatus: "Upload mode",
      quantumScore: null,
      quantumStatus: "N/A (upload)",
      decision,
      route: "classical_only" as const,
      tone: decision === "review" ? ("high" as const) : ("clear" as const),
      compact: true,
    };
  }

  const inspected = inspectedRow !== null && result ? result.results[inspectedRow] : null;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Upload CSV</CardTitle>
          <CardDescription className="mt-1">
            Upload any CSV (ULB or IEEE-CIS) of up to {maxBatchRows} rows. Needlecast detects the type, lets you fill missing values, scores with the trained model, and shows a credit-card trace for every transaction.
          </CardDescription>
        </div>
      </CardHeader>
      <label className="run-guidance">
        Choose a dataset file
        <input type="file" accept=".csv,text/csv" className="mt-1 text-xs" disabled={busy}
          onChange={(event) => void load(event.target.files?.[0])} />
      </label>

      {table && kind && (
        <p className="run-guidance text-xs">
          <Badge tone={kind === "unknown" ? "warn" : "info"}>{kindLabels[kind]}</Badge> {table.rows.length} rows, {table.header.length} columns
        </p>
      )}
      {kind === "ieee-identity" && <p className="run-guidance text-xs">Identity records cannot be scored alone. Upload the transaction file.</p>}
      {kind === "paysim" && <p className="run-guidance text-xs">No PaySim model is served yet, so this file will not be scored.</p>}

      {scorable && (
        <div className="run-guidance space-y-3 text-xs">
          {(kind === "ulb" || !table!.header.includes(amountColumnName)) && !(kind === "ulb" && columns.Amount !== undefined && !amountColumn) && (
            <label>
              Column that holds {amountName}
              <Select value={amountColumn} onChange={(event) => setAmountColumn(event.target.value)}>
                <option value="">Choose a column</option>
                {table!.header.map((name) => <option key={name}>{name}</option>)}
              </Select>
            </label>
          )}
          <Button variant="primary" disabled={busy || !source} onClick={() => void scoreRows()}>
            Score with {kind === "ulb" ? "ULB" : "IEEE"} model
          </Button>
        </div>
      )}

      {kind === "unknown" && (
        <div className="run-guidance space-y-2 text-xs">
          <p className="m-0">No model was trained on these columns, so it will not be scored.</p>
          <Button variant="secondary" disabled={busy}
            onClick={() => void run(async () => setAdvice(await identifyFile(table!.header.map((name) => name.slice(0, 64)))))}>
            Ask AI what this file is
          </Button>
          <p className="muted m-0">Only the column names are sent, never the rows.</p>
        </div>
      )}
      {advice && (
        <div role="status" className="run-guidance text-xs">
          <p className="m-0">
            <Badge tone={advice.source === "ai" ? "info" : "warn"}>{advice.source === "ai" ? `AI · ${advice.model}` : "Rules (no AI reply)"}</Badge>{" "}
            {advice.relation.replace("_", " ")}
          </p>
          <p className="mb-0">{advice.explanation}</p>
          {advice.amount_column && <p className="mb-0">Likely amount column: {advice.amount_column}</p>}
        </div>
      )}
      {error && <p role="alert" className="run-guidance text-xs font-medium text-danger">{error}</p>}

      {result && (
        <>
          <p className="run-guidance text-xs">
            Model {result.model_id}, XGBoost only. Review threshold {percent.format(result.threshold)}. Your columns carry{" "}
            {percent.format(result.column_coverage)} of what the model relies on; at least {percent.format(result.required_coverage)} is needed.
            {result.column_coverage < result.required_coverage && ` Add these columns: ${result.missing_columns.join(", ")}.`}
          </p>

          {/* AI Explanation */}
          {(explaining || explanation) && (
            <div role="status" className="run-guidance text-xs">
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
              <p className="muted mb-0">The AI receives scores, line numbers and column names, never your row values.</p>
            </div>
          )}

          {/* Credit card animation strip — one per row */}
          <div className="run-guidance">
            <p className="nc-eyebrow text-muted mb-3">Transaction cards</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.results.map((row, index) => {
                const props = cardPropsForRow(row, index);
                return (
                  <div key={row.row} className="cursor-pointer transition-transform hover:scale-[1.02]"
                    onClick={() => setInspectedRow(inspectedRow === index ? null : index)}>
                    <TransactionCard {...props} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Detail view for clicked card */}
          {inspected && (
            <div className="run-guidance border-t border-rule pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="nc-eyebrow text-ink m-0">
                  Inspecting line {table?.rows[inspectedRow!]?.line ?? inspectedRow! + 1}
                </p>
                <Button variant="secondary" size="sm" onClick={() => setInspectedRow(null)}>
                  Close
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
                <div>
                  <span className="text-muted">Risk score</span>
                  <p className="font-mono font-semibold m-0">{inspected.score == null ? "—" : percent.format(inspected.score)}</p>
                </div>
                <div>
                  <span className="text-muted">Decision</span>
                  <p className="m-0">
                    <Badge tone={inspected.decision === "review" ? "danger" : inspected.decision === "clear" ? "ok" : "warn"}>
                      {inspected.decision === "review" ? "Send to review" : inspected.decision === "clear" ? "Clear" : "Not enough info"}
                    </Badge>
                  </p>
                </div>
                <div>
                  <span className="text-muted">Status</span>
                  <p className="font-mono m-0">{inspected.status}</p>
                </div>
                <div>
                  <span className="text-muted">Top drivers</span>
                  <p className="font-mono m-0 text-xs">{inspected.drivers?.map((d) => d.column).join(", ") || "—"}</p>
                </div>
              </div>
            </div>
          )}

          {/* Results table */}
          <TableScroll label="Upload results">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>CSV line</TableHead>
                  <TableHead>Risk score</TableHead>
                  <TableHead>Decision</TableHead>
                  <TableHead>Raised by</TableHead>
                  <TableHead>Inspect</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.results.map((row, index) => (
                  <TableRow key={row.row} className={inspectedRow === index ? "bg-elevated" : ""}>
                    <TableCell className="font-mono">{table?.rows[row.row - 1]?.line}</TableCell>
                    <TableCell className="font-mono">{row.score == null ? "—" : percent.format(row.score)}</TableCell>
                    <TableCell>
                      <Badge tone={row.decision === "review" ? "danger" : row.decision === "clear" ? "ok" : "warn"}>
                        {row.decision === "review" ? "Send to review" : row.decision === "clear" ? "Clear" : "Not enough information"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono">{row.drivers?.map((d) => d.column).join(", ")}</TableCell>
                    <TableCell>
                      <Button variant="secondary" size="sm"
                        aria-pressed={inspectedRow === index}
                        onClick={() => setInspectedRow(inspectedRow === index ? null : index)}>
                        {inspectedRow === index ? "Close" : "View"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>

          {/* Fill missing values */}
          {gaps.length > 0 && (
            <div role="group" aria-label="Fill missing values" className="run-guidance space-y-3 text-xs">
              <p className="m-0">
                <strong>Fill missing values</strong> — the most important gaps in each row. Enter only values you
                know, leave the rest blank, then score again.
              </p>
              {gaps.slice(0, shownRows).map((row) => (
                <fieldset key={row.line} className="section-card">
                  <legend>
                    Line {row.line}
                    {row.status === "not_enough" && " · not scored yet"}
                  </legend>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                    {row.blank!.map((column) => (
                      <label key={column}>
                        {column}
                        <Input aria-label={`${column} for line ${row.line}`} value={fills[`${row.line}:${column}`] ?? ""}
                          onChange={(event) =>
                            setFills((previous) => ({ ...previous, [`${row.line}:${column}`]: event.target.value }))
                          } />
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              {gaps.length > shownRows && <p className="m-0">{gaps.length - shownRows} more rows have gaps. Fill those in the file.</p>}
              <Button variant="primary" disabled={busy || !gaps.some((row) => row.blank!.some((column) => fill(row.line, column)))}
                onClick={() => void scoreRows()}>
                Score again with these values
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
