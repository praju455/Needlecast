import { csvNumber, fields } from "./transaction-csv";

export type FileKind = "ulb" | "ieee" | "ieee-identity" | "paysim" | "unknown";

/** Columns that identify another dataset, even if some of its names also look like ULB inputs. */
const signatures: [FileKind, string[]][] = [
  ["ieee", ["transactiondt", "transactionamt", "productcd", "card1", "card4", "isfraud"]],
  ["ieee-identity", ["transactionid", "id01", "id02", "devicetype", "deviceinfo"]],
  ["paysim", ["step", "nameorig", "oldbalanceorg", "namedest", "isflaggedfraud"]],
];
const amountAliases = ["amount", "amt", "transactionamount"];

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

export type Table = { header: string[]; rows: { line: number; values: string[] }[]; lines: number };

export function readTable(csv: string): Table | undefined {
  try {
    const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
    const header = fields(lines[0], 1);
    const rows = lines.flatMap((text, index) =>
      index && text.trim() ? [{ line: index + 1, values: fields(text, index + 1) }] : [],
    );
    // Leave duplicate headers and short or long rows to the parser, which explains them.
    const sound = new Set(header).size === header.length && rows.every(({ values }) => values.length === header.length);
    return rows.length && sound ? { header, rows, lines: lines.length } : undefined;
  } catch {
    return undefined; // The parser reports broken CSV when the batch is submitted.
  }
}

export function detectKind(header: string[], features: string[]): FileKind {
  const names = new Set(header.map(plain));
  const other = signatures.find(([, marks]) => marks.filter((mark) => names.has(mark)).length >= 2);
  if (other) return other[0];
  return features.every((feature) => names.has(plain(feature))) ? "ulb" : "unknown";
}

/**
 * Match each model input to a column that differs only in case or punctuation. V1 to V28 are
 * anonymized, so no other column can stand in for them. Only Amount can be chosen by hand.
 */
export function matchColumns(header: string[], features: string[], amountColumn?: string) {
  const columns: Record<string, number> = {};
  for (const feature of features) {
    let index = header.indexOf(feature);
    if (index < 0) index = header.findIndex((name) => plain(name) === plain(feature));
    if (feature === "Amount") {
      if (amountColumn) index = header.indexOf(amountColumn);
      else if (index < 0) index = header.findIndex((name) => amountAliases.includes(plain(name)));
    }
    if (index >= 0) columns[feature] = index;
  }
  return columns;
}

const usable = (feature: string, value: string | undefined) =>
  value !== undefined && csvNumber.test(value) && Number.isFinite(Number(value)) && !(feature === "Amount" && Number(value) < 0);

export type BadRow = { line: number; problems: string[] };

/**
 * Rewrite the file with only the model inputs. Rows that still lack a value become blank lines, so
 * the others keep their line numbers. Nothing is guessed: a value comes from the file or the user.
 */
export function repair(table: Table, features: string[], columns: Record<string, number>, amounts: Record<number, string>) {
  const lines = Array<string>(table.lines).fill("");
  lines[0] = features.join(",");
  const skipped: BadRow[] = [];
  for (const { line, values } of table.rows) {
    const row = features.map((feature) => {
      const value = values[columns[feature]];
      return feature === "Amount" && !usable(feature, value) ? (amounts[line]?.trim() ?? "") : value;
    });
    const problems = features.filter((feature, i) => !usable(feature, row[i]));
    if (problems.length) skipped.push({ line, problems });
    else lines[line - 1] = row.join(",");
  }
  return { csv: lines.join("\n"), skipped, ready: table.rows.length - skipped.length };
}
