import { circuitMapLabel } from "@/components/charts/circuit-legend";
import { layout, overlapCircuit, type MapName } from "@/lib/circuits";
import { count } from "@/lib/format";

const row = 40, left = 40, top = 44, box = 30;
const colors = { H: "var(--nc-model-classical)", RY: "var(--nc-model-quantum)", RZ: "var(--nc-model-quantum)", ZZ: "#9b5de5" };

export function CircuitDrawing({ name, width, title = `${circuitMapLabel(name)} circuit` }: { name: MapName; width: number; title?: string }) {
  const { placed, half, columns } = layout(overlapCircuit(name, width), width);
  // A short circuit gets wider steps, so its two halves have room for their labels.
  const column = columns < 6 ? 130 : 46;
  const x = (position: number) => left + column / 2 + 8 + position * column;
  const y = (wire: number) => top + wire * row;
  const split = x(half) - column / 2;
  const right = x(columns) - column / 2 + 10;
  const height = y(width - 1) + 30;
  const links = placed.filter((gate) => gate.kind === "ZZ").length;
  return (
    <div tabIndex={0} role="region" aria-label={`${title} drawing, scrolls sideways`} className="overflow-x-auto rounded-xs border border-rule bg-elevated">
      <svg
        role="img"
        aria-label={`${circuitMapLabel(name)} circuit with ${width} qubits, ${count.format(placed.length)} gates and ${links ? count.format(links) : "no"} links between qubits`}
        width={right}
        height={height}
        viewBox={`0 0 ${right} ${height}`}
        className="block max-w-none font-mono"
      >
        <rect x={split} width={right - split} height={height} fill="var(--nc-ink)" opacity="0.045" />
        <text x={left} y={16} fontSize="11" fill="var(--nc-muted)">Payment θ</text>
        <text x={split + 8} y={16} fontSize="11" fill="var(--nc-muted)">Undo φ</text>
        {Array.from({ length: width }, (_, wire) => (
          <g key={wire}>
            <text x={10} y={y(wire) + 4} fontSize="12" fill="var(--nc-muted)">q{wire}</text>
            <line x1={left} x2={right} y1={y(wire)} y2={y(wire)} stroke="var(--nc-rule-strong)" strokeWidth="1.5" />
          </g>
        ))}
        {placed.map(({ kind, wires, undo, column: position }, index) => {
          const cx = x(position);
          if (kind === "ZZ") {
            return (
              <g key={index} data-gate={kind} stroke={colors.ZZ} fill={colors.ZZ}>
                <title>{`ZZ link between q${wires[0]} and q${wires[1]}`}</title>
                <line x1={cx} x2={cx} y1={y(wires[0])} y2={y(wires[1])} strokeWidth="2.5" />
                {wires.map((wire) => <circle key={wire} cx={cx} cy={y(wire)} r="5" />)}
              </g>
            );
          }
          return (
            <g key={index} data-gate={kind}>
              <title>{kind === "H" ? `Hadamard gate on q${wires[0]}` : `${undo ? "Reversed rotation" : "Rotation"} on q${wires[0]}`}</title>
              <rect x={cx - box / 2} y={y(wires[0]) - box / 2} width={box} height={box} rx="4" fill="var(--nc-surface)" stroke={colors[kind]} strokeWidth="2" />
              <text x={cx} y={y(wires[0]) + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--nc-ink)">
                {kind === "H" ? "H" : <>R<tspan fontSize="9" dy="2">{kind[1]}</tspan></>}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
