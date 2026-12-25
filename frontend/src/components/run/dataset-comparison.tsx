import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/charts/charts";
import { TableScroll } from "@/components/ui/table";
import { benchmarks, summarizeBenchmark } from "@/lib/benchmarks";
import { count } from "@/lib/format";

const pending = "Training pending";
const average = (value: number) => (Number.isInteger(value) ? count.format(value) : value.toFixed(1));

/** Compare each dataset on its own test window. Totals across datasets would be misleading. */
export function DatasetComparison() {
  const columns = Object.values(benchmarks).map(({ label, curves }) => ({
    label, curves, summary: curves && summarizeBenchmark(curves),
  }));
  const row = (name: string, value: (column: (typeof columns)[number]) => string | null) => [
    name, ...columns.map((column) => value(column) ?? pending),
  ];
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Results by dataset</CardTitle>
          <CardDescription className="mt-1">
            Measured on each dataset&apos;s own held-out test. Values are means across seeds at the thresholds frozen on validation.
          </CardDescription>
        </div>
        <Badge tone="live">Measured</Badge>
      </CardHeader>
      <TableScroll label="Results by dataset">
        <DataTable
          headers={["Measure", ...columns.map((column) => column.label)]}
          rows={[
            row("Test transactions", ({ curves }) => curves && count.format(curves.test_transactions)),
            row("Frauds in the test", ({ curves }) => curves && count.format(curves.test_fraud)),
            row("Caught by XGBoost", ({ summary }) => summary && average(summary.xgboost.caught)),
            row("Caught by XGBoost + QSVM", ({ summary }) => summary && average(summary.hybrid.caught)),
            row("Reviews, XGBoost → hybrid", ({ summary }) => summary && `${average(summary.xgboost.reviews)} → ${average(summary.hybrid.reviews)}`),
            row("Average precision, XGBoost → hybrid", ({ summary }) => summary && `${summary.xgboost.averagePrecision.toFixed(4)} → ${summary.hybrid.averagePrecision.toFixed(4)}`),
          ]}
        />
      </TableScroll>
      <p className="muted text-xs mt-3 mb-0">
        The datasets use different features and fraud rates, so each has its own models and the results are not added together.
      </p>
    </Card>
  );
}
