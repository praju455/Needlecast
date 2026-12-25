"use client";

import { useEffect, useRef, useState } from "react";
import { demoCases, demoPolicyId, demoTransaction } from "@/components/scoring/demo-cases";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { score, type PublishedRun, type ScoreResponse } from "@/lib/api";
import { routeLabels } from "@/lib/case-report";
import { percent } from "@/lib/format";

type Transaction = Record<string, number>;
type Baseline = { transaction: Transaction; result: ScoreResponse; inputs: string[] };

function limits(name: string, value: number) {
  return name === "Amount"
    ? { min: 0, max: Math.max(5000, Math.ceil(value * 2)), step: 1 }
    : { min: Math.min(-10, Math.floor(value - 5)), max: Math.max(10, Math.ceil(value + 5)), step: 0.1 };
}

export function WhatIf({ run, current }: { run: PublishedRun; current: string }) {
  const [baseline, setBaseline] = useState<Baseline>();
  const [values, setValues] = useState<Transaction>({});
  const [result, setResult] = useState<ScoreResponse>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => {
    clearTimeout(timer.current);
    request.current++;
  }, []);

  async function runScore(transaction: Transaction, done: (result: ScoreResponse) => void) {
    const id = ++request.current;
    setBusy(true);
    setError("");
    try {
      const response = await score({ feature_schema_id: run.feature_schema_id, transaction, mode: "live", explain: true });
      if (id === request.current) done(response);
    } catch (failure) {
      if (id === request.current) setError(failure instanceof Error ? failure.message : "Scoring is unavailable.");
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  function start(transaction: Transaction) {
    clearTimeout(timer.current);
    void runScore(transaction, (response) => {
      const drivers = (response.evidence?.shap ?? []).map((item) => item.feature).filter((name) => name !== "Amount");
      setBaseline({ transaction, result: response, inputs: ["Amount", ...drivers.slice(0, 5)] });
      setValues(transaction);
      setResult(response);
    });
  }

  function startFromCurrent() {
    try {
      const parsed = JSON.parse(current) as Transaction;
      if (!parsed || run.feature_names.some((name) => typeof parsed[name] !== "number") || parsed.Amount < 0) throw new Error();
      start(Object.fromEntries(run.feature_names.map((name) => [name, parsed[name]])));
    } catch {
      setError("The Single transaction form does not contain a complete transaction.");
    }
  }

  function change(name: string, value: number) {
    if (!Number.isFinite(value) || (name === "Amount" && value < 0)) return;
    const next = { ...values, [name]: value };
    setValues(next);
    setBusy(true);
    request.current++;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void runScore(next, setResult), 250);
  }

  const demos = run.policy_id === demoPolicyId ? demoCases : [];
  const flipped = baseline && result && baseline.result.decision !== result.decision;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>What-if testing</CardTitle>
            <CardDescription className="mt-1">Pick a starting transaction, change its inputs, and see whether the decision changes. Tests do not open cases.</CardDescription>
          </div>
        </CardHeader>
        <div className="actions m-0">
          {demos.map((demo, index) => (
            <Button key={demo.label} size="sm" variant="secondary" onClick={() => start(demoTransaction(demo.features))}>
              {index ? "Start from borderline case" : "Start from low-risk case"}
            </Button>
          ))}
          {!demos.length && (
            <Button size="sm" variant="secondary" onClick={() => start(Object.fromEntries(run.feature_names.map((name) => [name, name === "Amount" ? 42.5 : 0])))}>
              Start from synthetic example
            </Button>
          )}
          <Button size="sm" variant="secondary" disabled={!current.trim()} onClick={startFromCurrent}>Use Single transaction input</Button>
        </div>
        {error && <p role="alert" className="text-sm font-medium text-danger mt-3 mb-0">{error}</p>}
      </Card>
      {baseline && result && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Change the inputs</CardTitle>
              <Button size="sm" variant="ghost" onClick={() => start(baseline.transaction)}>Reset</Button>
            </CardHeader>
            <div className="space-y-4">
              {baseline.inputs.map((name) => {
                const original = baseline.transaction[name];
                return (
                  <div key={name}>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <strong className="font-mono text-ink">{name}</strong>
                      <span className="font-mono text-muted">was {original} · now {values[name]}</span>
                    </div>
                    <input
                      type="range"
                      aria-label={name}
                      className="w-full accent-[var(--nc-accent)]"
                      {...limits(name, original)}
                      value={values[name]}
                      onChange={(event) => change(name, Number(event.target.value))}
                    />
                  </div>
                );
              })}
            </div>
            <p className="muted text-xs mt-3 mb-0">
              Shows Amount and the inputs that mattered most to XGBoost. V1–V28 are anonymized, so this tests how the model reacts and does not explain real customer behavior.
            </p>
          </Card>
          <Card aria-busy={busy}>
            <CardHeader>
              <CardTitle>Result</CardTitle>
              {busy && <span role="status" className="font-mono text-xs text-muted">Scoring…</span>}
            </CardHeader>
            <p aria-live="polite" className="mt-0 text-lg font-medium text-ink">
              {flipped
                ? `The decision changed to ${result.decision === "review" ? "Send to review" : "Clear"}.`
                : "The decision stayed the same."}
            </p>
            <div className="mt-4">
            <TableScroll label="What-if result">
              <Table>
                <TableHeader><TableRow><TableHead>Measure</TableHead><TableHead>Original</TableHead><TableHead>Changed</TableHead></TableRow></TableHeader>
                <TableBody>
                  {([
                    ["XGBoost score", (r) => percent.format(r.classical.score)],
                    ["QSVM score", (r) => (r.quantum ? percent.format(r.quantum.score) : "Skipped")],
                    ["Final score", (r) => percent.format(r.final_score)],
                    ["Review threshold", (r) => (r.threshold == null ? "Off" : percent.format(r.threshold))],
                    ["Route", (r) => routeLabels[r.route]],
                  ] as [string, (r: ScoreResponse) => string][]).map(([name, read]) => (
                    <TableRow key={name}><TableCell>{name}</TableCell><TableCell>{read(baseline.result)}</TableCell><TableCell>{read(result)}</TableCell></TableRow>
                  ))}
                  <TableRow>
                    <TableCell>Decision</TableCell>
                    {[baseline.result, result].map((item, index) => (
                      <TableCell key={index}><Badge tone={item.decision === "review" ? "danger" : "ok"}>{item.decision === "review" ? "Review" : "Clear"}</Badge></TableCell>
                    ))}
                  </TableRow>
                </TableBody>
              </Table>
            </TableScroll>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
