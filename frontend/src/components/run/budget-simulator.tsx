"use client";

import { useState } from "react";
import { PolicyCurveChart } from "@/components/charts/charts";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { atBudget, type ReviewCurves } from "@/lib/benchmarks";
import { count, inr, percent } from "@/lib/format";

function verdict(difference: number) {
  if (difference === 0) return "Both catch the same number of frauds at this budget.";
  const amount = Math.abs(difference);
  return `${difference > 0 ? "The hybrid" : "XGBoost alone"} catches ${count.format(amount)} more fraud${amount === 1 ? "" : "s"} at this budget.`;
}

export function Simulator({ curves }: { curves: ReviewCurves }) {
  const [seed, setSeed] = useState(curves.runs[0].seed);
  const run = curves.runs.find((item) => item.seed === seed) ?? curves.runs[0];
  const nearest = (target: number) =>
    curves.budgets.reduce((best, value, index) => (Math.abs(value - target) < Math.abs(curves.budgets[best] - target) ? index : best), 0);
  const [index, setIndex] = useState(() => nearest(run.xgboost.frozen_reviews));
  const [falseAlertCost, setFalseAlertCost] = useState("35");
  const parsedCost = Number(falseAlertCost);
  const validCost = falseAlertCost.trim() !== "" && Number.isFinite(parsedCost) && parsedCost >= 0;
  const cost = validCost ? parsedCost : 0;
  const classical = atBudget(curves, run.xgboost, index, cost);
  const hybrid = atBudget(curves, run.hybrid, index, cost);
  const money = (value: number) => (validCost ? inr.format(value) : "—");
  const rows: [string, string, string][] = [
    ["Frauds caught", ...([classical, hybrid].map((p) => `${count.format(p.caught)} of ${count.format(curves.test_fraud)}`) as [string, string])],
    ["Frauds missed", count.format(classical.missed), count.format(hybrid.missed)],
    ["False alerts", count.format(classical.falseAlerts), count.format(hybrid.falseAlerts)],
    ["Alerts that are fraud", ...([classical, hybrid].map((p) => (p.precision === null ? "—" : percent.format(p.precision))) as [string, string])],
    ["Estimated cost", money(classical.cost), money(hybrid.cost)],
  ];

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>How many transactions can your team review?</CardTitle>
          <Badge tone="live">Measured on {curves.dataset} test data</Badge>
        </CardHeader>
        <div className="flex flex-wrap items-center gap-5">
          <output htmlFor="review-budget" className="font-mono text-4xl font-medium tabular-nums text-accent">
            {count.format(curves.budgets[index])}
          </output>
          <input
            id="review-budget"
            type="range"
            aria-label="Transactions to review"
            aria-valuetext={`${curves.budgets[index]} transactions`}
            className="min-w-52 flex-1 accent-[var(--nc-accent)]"
            min={0}
            max={curves.budgets.length - 1}
            value={index}
            onChange={(event) => setIndex(Number(event.target.value))}
          />
        </div>
        <p className="muted text-xs mt-2 mb-0">
          Out of {count.format(curves.test_transactions)} test transactions, starting with the highest scores.
        </p>
        <div className="mt-4 flex flex-wrap gap-4">
          <label>
            Model run
            <select value={seed} onChange={(event) => setSeed(Number(event.target.value))}>
              {curves.runs.map((item) => <option key={item.seed} value={item.seed}>Seed {item.seed}</option>)}
            </select>
          </label>
          <label>
            Cost per false alert (₹)
            <input type="number" min="0" step="5" value={falseAlertCost} aria-invalid={!validCost} onChange={(event) => setFalseAlertCost(event.target.value)} />
          </label>
        </div>
      </Card>
      <Card>
        <p role="status" className="mt-0 mb-4 text-lg font-medium text-ink">{verdict(hybrid.caught - classical.caught)}</p>
        <TableScroll label="Review budget results">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Measure</TableHead><TableHead>XGBoost only</TableHead><TableHead>XGBoost + QSVM</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(([name, a, b]) => (
                <TableRow key={name}>
                  <TableCell>{name}</TableCell><TableCell className="font-mono">{a}</TableCell><TableCell className="font-mono">{b}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
        <p className="muted text-xs mt-3 mb-0">
          Estimated cost is the value of missed fraud plus the cost of false alerts, counting one dataset amount unit as ₹1. It is illustrative.
        </p>
      </Card>
      <PolicyCurveChart
        title="Frauds caught by review budget"
        description={`Seed ${run.seed}. The vertical line marks the budget you chose.`}
        budgets={curves.budgets}
        classical={run.xgboost.caught}
        hybrid={run.hybrid.caught}
        selected={index}
      />
      <Card>
        <CardTitle className="mb-2">How to read this</CardTitle>
        <p className="text-sm text-muted m-0">
          This replays one historical test window whose answers are already known. Small gaps at a single budget can disappear with
          another seed, so check all five before drawing a conclusion. A real review budget should be chosen on validation data.
        </p>
      </Card>
    </>
  );
}
