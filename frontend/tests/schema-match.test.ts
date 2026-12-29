import { describe, expect, it } from "vitest";
import { detectKind, matchColumns, readTable, repair } from "@/components/scoring/schema-match";
import { parseTransactions } from "@/components/scoring/transaction-csv";

const features = ["V1", "V2", "Amount"];

describe("schema matching", () => {
  it("does not treat an IEEE file as ULB, even with Amount renamed", () => {
    expect(detectKind(["TransactionDT", "ProductCD", "card1", "V1", "V2", "Amount"], features)).toBe("ieee");
  });

  it("fixes names, takes typed amounts and keeps line numbers", () => {
    const table = readTable("v1,v_2,price\n1,2,\n,2,5\n3,4,9")!;
    expect(detectKind(table.header, features)).toBe("unknown");
    const columns = matchColumns(table.header, features, "price");
    const fixed = repair(table, features, columns, { 2: "7.5" });
    expect(fixed.skipped).toEqual([{ line: 3, problems: ["V1"] }]);
    expect(parseTransactions(fixed.csv, features)).toEqual([
      { line: 2, transaction: { V1: 1, V2: 2, Amount: 7.5 } },
      { line: 4, transaction: { V1: 3, V2: 4, Amount: 9 } },
    ]);
  });

  it("never fills a missing anonymized column", () => {
    const table = readTable("V1,Amount\n1,2")!;
    expect(matchColumns(table.header, features)).not.toHaveProperty("V2");
    expect(repair(table, features, matchColumns(table.header, features), {}).ready).toBe(0);
  });
});
