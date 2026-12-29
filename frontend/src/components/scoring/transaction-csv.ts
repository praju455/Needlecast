export const maxBatchRows = 100;
export const maxCsvSize = 256_000;
export const csvNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

export function fields(line: string, lineNumber: number): string[] {
  const field = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/gy;
  const values = [];
  for (;;) {
    const match = field.exec(line);
    if (!match) throw new Error(`Line ${lineNumber} contains invalid CSV quoting.`);
    values.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim());
    if (!match[3]) return values;
  }
}

/** Read the start of a CSV of any size, ending on a whole line. */
export async function readCsvStart(file: File) {
  const text = await file.slice(0, maxCsvSize).text();
  return file.size > maxCsvSize ? text.slice(0, text.lastIndexOf("\n") + 1) : text;
}

/** Check every row before scoring. With `firstRows`, use the first rows of a long file instead of rejecting it. */
export function parseTransactions(csv: string, featureNames: string[], firstRows = false) {
  if (csv.length > maxCsvSize) throw new Error("Use a CSV under 256 KB.");
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const header = fields(lines[0], 1).map(name => name.toLowerCase());
  if (new Set(header).size !== header.length) throw new Error("CSV headers must be unique.");
  const columns = featureNames.map(name => header.indexOf(name.toLowerCase()));
  const missing = featureNames.filter((_, index) => columns[index] < 0);
  if (missing.length) {
    const names = missing.slice(0, 5).join(", ") + (missing.length > 5 ? ` and ${missing.length - 5} more` : "");
    throw new Error(`The CSV is missing these columns: ${names}. The model needs V1 through V28 and Amount.`);
  }
  const transactions = [];
  for (let index = 1; index < lines.length; index++) {
    if (!lines[index].trim()) continue;
    if (transactions.length === maxBatchRows && firstRows) break;
    if (transactions.length === maxBatchRows) throw new Error(`Use at most ${maxBatchRows} transactions per batch.`);
    const line = index + 1;
    const values = fields(lines[index], line);
    if (values.length !== header.length) throw new Error(`Line ${line} doesn't match the CSV header.`);
    const transaction = Object.fromEntries(featureNames.map((name, i) => {
      const value = values[columns[i]];
      const number = Number(value);
      if (!csvNumber.test(value) || !Number.isFinite(number) || (name === "Amount" && number < 0)) {
        throw new Error(`Line ${line} has an invalid ${name} value.`);
      }
      return [name, number];
    }));
    transactions.push({ line, transaction });
  }
  if (!transactions.length) throw new Error("Add at least one transaction below the header.");
  return transactions;
}
