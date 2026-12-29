"use client";

import { useState } from "react";
import { DataTable } from "@/components/charts/charts";
import { CircuitDrawing } from "@/components/charts/circuit-drawing";
import { KpiStrip } from "@/components/dashboard/primitives";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import results from "@/content/qubits-ulb.json";
import { percent } from "@/lib/format";

const { runs, test_fraud: frauds } = results;
type Width = "q4" | "q8";
type Measure = "variance_kept" | "validation_ap";
const mean = (width: Width, key: Measure) => runs.reduce((sum, run) => sum + run[width][key], 0) / runs.length;
const score = (width: Width, key: Measure) => mean(width, key).toFixed(4);
const kept = (width: Width) => percent.format(mean(width, "variance_kept"));

export function QubitComparison() {
  const [width, setWidth] = useState<Width>("q4");
  const seed42 = runs[0];
  const qubits = width === "q4" ? 4 : 8;
  return (
    <Card>
      <CardTitle className="mb-3">PCA experiment: 4 qubits or 8?</CardTitle>
      <fieldset className="m-0 mb-4 flex flex-wrap items-center gap-2 border-0 p-0">
        <legend className="sr-only">Number of qubits</legend>
        {(["q4", "q8"] as const).map((key) => (
          <label className="nc-option" key={key}>
            <input type="radio" name="qubit-count" value={key} checked={key === width} onChange={() => setWidth(key)} />
            {key === "q4" ? "4 qubits" : "8 qubits"}
          </label>
        ))}
        <Badge tone={width === "q8" ? "live" : "stub"}>{width === "q8" ? "Our choice" : "Experiment only"}</Badge>
      </fieldset>
      <p className="mt-0 mb-4 max-w-3xl text-sm text-muted">
        29 input features → PCA → {qubits} features → {qubits} qubits. Both sizes use the Angle circuit.
      </p>
      <CircuitDrawing name="angle" width={qubits} title={`PCA experiment, ${qubits}-qubit circuit`} />
      <div className="mt-4">
        <KpiStrip
          columns={3}
          items={[
            { label: "Variation kept", value: kept(width), hint: "Average of five seeds" },
            { label: "Validation score", value: score(width, "validation_ap"), accent: true, hint: "Average precision used to choose the size" },
            { label: "Frauds caught, seed 42", value: `${seed42[width].caught} of ${frauds}`, hint: `Test data, ${seed42.reviews} payments reviewed` },
          ]}
        />
      </div>
      <h3 className="mt-6 mb-3 text-base">Frauds caught on the test data</h3>
      <TableScroll label="Frauds caught with 4 and 8 qubits">
        <DataTable
          headers={["Seed", "Payments reviewed", "8 qubits", "4 qubits", "4 qubits, blend refitted"]}
          rows={runs.map((run) => [run.seed, run.reviews, run.q8.caught, run.q4.caught, run.q4.refit_caught])}
        />
      </TableScroll>
      <p className="mt-3 mb-0 max-w-3xl text-xs text-muted">
        Out of {frauds} frauds. In each seed, both sizes send the same number of payments to review, so these counts can differ
        slightly from the main results. The blend combines the XGBoost and QSVM scores. This is an exploratory test on a simulator.
      </p>
      <h3 className="mt-6 mb-3 text-base">Why we still use 8 qubits</h3>
      {/* The wording assumes the results of scripts/evaluate_ulb_qubits.py, which the unit test checks. */}
      <p className="m-0 max-w-3xl text-sm">
        8 qubits keep more of the data ({kept("q8")} against {kept("q4")}) and scored higher on validation in all five seeds.
        The extra fraud 4 qubits caught is one payment, seen in only two of five seeds, so it isn&apos;t enough to switch.
        Test scores are nearly level, so we don&apos;t claim 8 catches more fraud.
      </p>
    </Card>
  );
}
