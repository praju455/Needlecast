import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CircuitExplorer } from "@/components/run/circuit-explorer";
import { depth, overlapCircuit, type MapName } from "@/lib/circuits";

afterEach(cleanup);
const circuits = [
  { name: "angle", width: 8, depth: 2, transpiled_depth: 4, two_qubit_gates: 0 },
  { name: "zz", width: 8, depth: 18, transpiled_depth: 45, two_qubit_gates: 26 },
  { name: "iqp", width: 8, depth: 50, transpiled_depth: 386, two_qubit_gates: 559 },
];

describe("circuit switch", () => {
  // Counts from the Qiskit report in docs/roadmap/M05-quantum-diagnostics.md.
  it.each<[MapName, number, number, number]>([["angle", 16, 2, 0], ["zz", 46, 18, 14], ["iqp", 176, 50, 112]])(
    "%s matches the measured Qiskit circuit", (name, size, levels, links) => {
      const gates = overlapCircuit(name, 8);
      expect(gates).toHaveLength(size);
      expect(depth(gates, 8)).toBe(levels);
      expect(gates.filter((gate) => gate.kind === "ZZ")).toHaveLength(links);
    });

  it("starts on the circuit in use, marks it, and draws every gate of the others", () => {
    const { container } = render(<CircuitExplorer circuits={circuits} used="angle" />);
    expect(screen.getByText("Used in our model")).toBeTruthy();
    expect(container.querySelectorAll("[data-gate]")).toHaveLength(16);
    fireEvent.click(screen.getByLabelText("IQP"));
    expect(screen.queryByText("Used in our model")).toBeNull();
    expect(screen.getByText("Tested, not used")).toBeTruthy();
    expect(container.querySelectorAll("[data-gate]")).toHaveLength(176);
  });

  it("draws nothing when the measured depth does not match", () => {
    const { container } = render(<CircuitExplorer circuits={[{ ...circuits[1], depth: 9 }]} />);
    expect(container.querySelector("[data-gate]")).toBeNull();
  });
});
