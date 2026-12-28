"use client";

import { useState } from "react";
import { CircuitDrawing } from "@/components/charts/circuit-drawing";
import { circuitMapLabel } from "@/components/charts/circuit-legend";
import { ResourceState } from "@/components/common/resource-state";
import { KpiStrip } from "@/components/dashboard/primitives";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { depth, isMapName, overlapCircuit, type MapName } from "@/lib/circuits";
import type { RunEvidence } from "@/lib/api";
import { count } from "@/lib/format";

const about: Record<MapName, string> = {
  angle: "Each feature turns its own qubit with a rotation (R). Nothing links the qubits, so there is no entanglement and a normal computer can work out the result exactly.",
  zz: "H gates put every qubit into superposition, rotations (R) add the features, and ZZ gates link each qubit to its neighbour.",
  iqp: "Like ZZ, but every qubit is linked to every other one, and the whole pattern is applied twice.",
};

export function CircuitExplorer({ circuits, used }: { circuits: RunEvidence["circuits"]; used?: string }) {
  const [picked, setPicked] = useState(used);
  const row = circuits.find((item) => item.name === picked) ?? circuits[0];
  const gates = isMapName(row.name) ? overlapCircuit(row.name, row.width) : [];
  // Draw a circuit only when it matches the depth measured for this run.
  const drawable = isMapName(row.name) && depth(gates, row.width) === row.depth;
  const links = gates.filter((gate) => gate.kind === "ZZ").length;
  return (
    <Card>
      <CardTitle className="mb-3">Compare the circuits</CardTitle>
      <fieldset className="m-0 mb-4 flex flex-wrap items-center gap-2 border-0 p-0">
        <legend className="sr-only">Circuit</legend>
        {circuits.map(({ name }) => (
          <label className="nc-option" key={name}>
            <input type="radio" name="circuit-map" value={name} checked={name === row.name} onChange={() => setPicked(name)} />
            {circuitMapLabel(name)}
          </label>
        ))}
        {used && <Badge tone={row.name === used ? "live" : "stub"}>{row.name === used ? "Used in our model" : "Tested, not used"}</Badge>}
      </fieldset>
      {drawable && isMapName(row.name) ? (
        <>
          <p className="mt-0 mb-4 max-w-3xl text-sm text-muted">{about[row.name]}</p>
          <CircuitDrawing name={row.name} width={row.width} />
          <p className="mt-3 mb-4 max-w-3xl text-xs text-muted">
            The left half encodes the payment being scored (θ). The shaded half undoes a stored example (φ). The closer the
            qubits return to zero, the more alike the two payments are. Scroll sideways to see the whole circuit.
          </p>
          <KpiStrip
            columns={3}
            items={[
              { label: "Gates", value: count.format(gates.length), accent: true, hint: `On ${row.width} qubits, before compiling` },
              { label: "Links between qubits", value: links, hint: links ? `${count.format(row.two_qubit_gates)} two-qubit gates after compiling` : "No entanglement" },
              { label: "Depth", value: row.depth, hint: `${count.format(row.transpiled_depth)} after compiling` },
            ]}
          />
        </>
      ) : <ResourceState empty emptyMessage="This run has no matching drawing for this circuit." />}
      {used === "angle" && (
        <p className="mt-4 mb-0 max-w-3xl border-t border-rule pt-4 text-sm">
          <strong>Why Angle?</strong> We tried all three on validation data with five random seeds, and Angle scored best every
          time. It is also the simplest. All of this ran on a simulator, and we claim no quantum advantage.
        </p>
      )}
    </Card>
  );
}
