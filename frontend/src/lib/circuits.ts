/** Gate lists for the overlap circuits, in the order of ml/src/needlecast_ml/quantum/circuits.py. */

export type MapName = "angle" | "zz" | "iqp";
export type Gate = { kind: "H" | "RY" | "RZ" | "ZZ"; wires: number[]; undo: boolean };

export const isMapName = (name: string): name is MapName => ["angle", "zz", "iqp"].includes(name);

function encoding(name: MapName, width: number): Omit<Gate, "undo">[] {
  const wires = Array.from({ length: width }, (_, wire) => wire);
  if (name === "angle") return wires.map((wire) => ({ kind: "RY", wires: [wire] }));
  const pairs = wires.flatMap((left) => wires.filter((right) => (name === "zz" ? right === left + 1 : right > left)).map((right) => [left, right]));
  const layer: Omit<Gate, "undo">[] = [
    ...wires.map((wire) => ({ kind: "H" as const, wires: [wire] })),
    ...wires.map((wire) => ({ kind: "RZ" as const, wires: [wire] })),
    ...pairs.map((pair) => ({ kind: "ZZ" as const, wires: pair })),
  ];
  return name === "iqp" ? [...layer, ...layer] : layer;
}

/** Encode the scored payment, then undo the encoding of a support example. */
export function overlapCircuit(name: MapName, width: number): Gate[] {
  const gates = encoding(name, width);
  return [
    ...gates.map((gate) => ({ ...gate, undo: false })),
    ...gates.toReversed().map((gate) => ({ ...gate, undo: true })),
  ];
}

/** Longest chain of gates that must run one after another. */
export function depth(gates: Gate[], width: number): number {
  const busy = Array<number>(width).fill(0);
  for (const { wires } of gates) {
    const level = Math.max(...wires.map((wire) => busy[wire])) + 1;
    wires.forEach((wire) => { busy[wire] = level; });
  }
  return Math.max(...busy);
}

/** Columns for drawing. A ZZ line also blocks the wires it crosses, and the two halves stay apart. */
export function layout(gates: Gate[], width: number) {
  const next = Array<number>(width).fill(0);
  let half = 0;
  const placed = gates.map((gate, index) => {
    if (gate.undo && !gates[index - 1]?.undo) {
      half = Math.max(...next);
      next.fill(half);
    }
    const [first, last] = [gate.wires[0], gate.wires[gate.wires.length - 1]];
    const column = Math.max(...next.slice(first, last + 1));
    next.fill(column + 1, first, last + 1);
    return { ...gate, column };
  });
  return { placed, half, columns: Math.max(...next) };
}
