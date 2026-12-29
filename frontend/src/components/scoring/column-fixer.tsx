import { Input, Select } from "@/components/ui/forms";
import type { FileKind, Table, BadRow } from "./schema-match";

const otherFiles: Record<Exclude<FileKind, "ulb" | "unknown">, string> = {
  ieee: "an IEEE-CIS transaction file",
  "ieee-identity": "an IEEE-CIS identity file",
  paysim: "a PaySim file",
};
const shownRows = 10;

type Props = {
  kind: FileKind;
  table: Table;
  features: string[];
  columns: Record<string, number>;
  skipped: BadRow[];
  ready: number;
  amountColumn: string;
  onAmountColumn: (name: string) => void;
  amounts: Record<number, string>;
  onAmount: (line: number, value: string) => void;
};

export function ColumnFixer({ kind, table, features, columns, skipped, ready, amountColumn, onAmountColumn, amounts, onAmount }: Props) {
  if (kind !== "ulb" && kind !== "unknown") {
    return (
      <div role="status" className="run-guidance text-xs">
        <strong>This looks like {otherFiles[kind]}.</strong> The active model was trained on ULB only, and these columns
        mean something different, so the ULB model will not score it. Use Other datasets below.
      </div>
    );
  }
  const missing = features.filter((feature) => !(feature in columns));
  const blocked = missing.filter((feature) => feature !== "Amount");
  if (blocked.length) {
    return (
      <div role="status" className="run-guidance text-xs">
        <strong>
          Matched {features.length - missing.length} of {features.length} required columns.
        </strong>{" "}
        Missing: {blocked.join(", ")}. These are anonymized values that cannot be typed in or taken from other columns.
        Export the file again with them included.
      </div>
    );
  }
  const renamed = features.filter((feature) => feature in columns && table.header[columns[feature]] !== feature);
  const amountNeedsChoice = !features.every((feature) => table.header.includes(feature));
  // A row can be completed here only if a usable Amount is all it lacks.
  const fixable = table.rows.filter(({ line }) =>
    skipped.some((row) => row.line === line && row.problems.join() === "Amount") || line in amounts,
  );

  return (
    <div role="group" aria-label="Complete the required information" className="run-guidance space-y-3 text-xs">
      <p className="m-0">
        <strong>
          {ready} of {table.rows.length} rows are ready to score.
        </strong>
      </p>
      {renamed.length > 0 && (
        <p className="m-0">
          Matched by name: {renamed.map((feature) => `${table.header[columns[feature]]} → ${feature}`).join(", ")}
        </p>
      )}
      {amountNeedsChoice && (
        <label>
          Column that holds Amount (same units as the ULB data)
          <Select value={amountColumn || table.header[columns.Amount] || ""} onChange={(event) => onAmountColumn(event.target.value)}>
            <option value="">Choose a column</option>
            {table.header.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </Select>
        </label>
      )}
      {"Amount" in columns && fixable.slice(0, shownRows).map(({ line }) => (
        <label key={line}>
          Amount for line {line}
          <Input inputMode="decimal" value={amounts[line] ?? ""} onChange={(event) => onAmount(line, event.target.value)} />
        </label>
      ))}
      {fixable.length > shownRows && <p className="m-0">{fixable.length - shownRows} more rows lack Amount. Fix those in the file.</p>}
      {skipped.length > 0 && (
        <p className="m-0 text-danger">
          Will not be scored, review by hand: {skipped.slice(0, shownRows).map(({ line }) => `line ${line}`).join(", ")}
          {skipped.length > shownRows && ` and ${skipped.length - shownRows} more`}.
        </p>
      )}
    </div>
  );
}
