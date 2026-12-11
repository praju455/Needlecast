export const maxBatchRows = 100;
export const maxCsvSize = 256_000;

function fields(line: string, lineNumber: number): string[] {
  const field = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/gy;
  const values = [];
  for (;;) {
    const match = field.exec(line);
    if (!match) throw new Error(`Line ${lineNumber} contains invalid CSV quoting.`);
    values.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim());
    if (!match[3]) return values;
  }
}

export function parseTransactions(csv: string, featureNames: string[]) {
  if (csv.length > maxCsvSize) throw new Error("Use a CSV under 256 KB.");
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const header = fields(lines[0], 1);
  if (new Set(header).size !== header.length) throw new Error("CSV headers must be unique.");
  const columns = featureNames.map(name => header.indexOf(name));
  if (columns.some(column => column < 0)) {
    throw new Error("Include every required model feature as a CSV column.");
  }
  const transactions = [];
  for (let index = 1; index < lines.length; index++) {
    if (!lines[index].trim()) continue;
    if (transactions.length === maxBatchRows) throw new Error(`Use at most ${maxBatchRows} transactions per batch.`);
    const line = index + 1;
    const values = fields(lines[index], line);
    if (values.length !== header.length) throw new Error(`Line ${line} doesn't match the CSV header.`);
    const transaction = Object.fromEntries(featureNames.map((name, i) => {
      const value = values[columns[i]];
      const number = Number(value);
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(number) || (name === "Amount" && number < 0)) {
        throw new Error(`Line ${line} has an invalid ${name} value.`);
      }
      return [name, number];
    }));
    transactions.push({ line, transaction });
  }
  if (!transactions.length) throw new Error("Add at least one transaction below the header.");
  return transactions;
}
