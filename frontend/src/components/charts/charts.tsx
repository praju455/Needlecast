"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { useThemeMode } from "@/components/layout/theme-toggle";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { buildChartThemeOption, getChartPalette } from "@/lib/chart-theme";

const ECharts = dynamic(() => import("echarts-for-react"), {
  ssr: false,
  loading: () => <p role="status" className="py-12 text-center font-mono text-xs text-muted">Loading chart…</p>,
});

type Point = { x: number; y: number; low?: number | null; high?: number | null };
type Trend = { label: string; value: number };

function Chart({
  title,
  description,
  option,
  table,
  height = 300,
  legend,
}: {
  title: string;
  description: string;
  option: Record<string, unknown>;
  table: ReactNode;
  height?: number;
  legend?: ReactNode;
}) {
  const theme = useThemeMode();
  const baseOption = buildChartThemeOption(theme);
  return (
    <Card className="p-4 sm:p-5">
      <figure className="m-0">
        <CardHeader className="mb-2">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription className="mt-1">{description}</CardDescription>
          </div>
        </CardHeader>
        {legend}
        <div aria-label={title} role="img" className="my-2">
          <ECharts
            option={{
              ...baseOption,
              ...option,
              tooltip: {
                ...baseOption.tooltip,
                ...((option.tooltip as Record<string, unknown> | undefined) ?? {}),
              },
            }}
            style={{ height: `${height}px`, width: "100%" }}
            notMerge
          />
        </div>
        <details open={process.env.NEXT_PUBLIC_CHARTS_AVAILABLE === "false" ? true : undefined} className="mt-3">
          <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-[0.1em] text-muted hover:text-accent">
            View data table
          </summary>
          <div className="mt-2">
            <TableScroll label={`${title} data`}>{table}</TableScroll>
          </div>
        </details>
      </figure>
    </Card>
  );
}

export function DataTable({
  headers,
  rows,
}: {
  headers: readonly string[];
  rows: ReadonlyArray<ReadonlyArray<ReactNode>>;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {headers.map((header) => (
            <TableHead key={header}>{header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, i) => (
          <TableRow key={i}>
            {row.map((cell, index) => (
              <TableCell key={index}>{cell}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function BarChart({ title, description, data }: { title: string; description: string; data: Trend[] }) {
  const theme = useThemeMode();
  const palette = getChartPalette(theme);
  return (
    <Chart
      title={title}
      description={description}
      option={{
        grid: { left: 48, right: 20, top: 24, bottom: 42 },
        xAxis: {
          type: "category",
          data: data.map((item) => item.label),
          axisLine: { lineStyle: { color: palette.axisLine } },
          axisLabel: { color: palette.muted, fontSize: 11 },
        },
        yAxis: {
          type: "value",
          axisLine: { lineStyle: { color: palette.axisLine } },
          axisLabel: { color: palette.muted, fontSize: 11 },
          splitLine: { lineStyle: { color: palette.splitLine } },
        },
        tooltip: { trigger: "axis" },
        series: [
          {
            type: "bar",
            barMaxWidth: 38,
            itemStyle: { color: palette.series[0], borderRadius: [2, 2, 0, 0] },
            data: data.map((item) => item.value),
          },
        ],
      }}
      table={<DataTable headers={["Category", "Value"]} rows={data.map((i) => [i.label, i.value])} />}
    />
  );
}

export function PolicyMetricChart({
  title,
  description,
  classical,
  hybrid,
  maximum,
  formatValue,
  formatAxis,
}: {
  title: string;
  description: string;
  classical: number;
  hybrid: number;
  maximum: number;
  formatValue: (value: number) => string;
  formatAxis?: (value: number) => string;
}) {
  const palette = getChartPalette(useThemeMode());
  const policies = ["XGBoost only", "XGBoost + QSVM"];
  const values = [classical, hybrid];
  return (
    <Chart
      title={title}
      description={description}
      height={168}
      option={{
        grid: { left: 112, right: 64, top: 12, bottom: 28 },
        xAxis: {
          type: "value",
          min: 0,
          max: maximum,
          splitNumber: 2,
          axisLabel: { color: palette.muted, fontSize: 10, formatter: formatAxis },
          splitLine: { lineStyle: { color: palette.splitLine } },
        },
        yAxis: {
          type: "category",
          inverse: true,
          data: policies,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: palette.text, fontSize: 11 },
        },
        tooltip: { trigger: "item", valueFormatter: formatValue },
        series: [{
          type: "bar",
          barMaxWidth: 20,
          label: {
            show: true,
            position: "right",
            color: palette.text,
            fontSize: 11,
            formatter: ({ dataIndex }: { dataIndex: number }) => formatValue(values[dataIndex]),
          },
          data: values.map((value, index) => ({
            value,
            itemStyle: { color: palette.series[index === 0 ? 0 : 2], borderRadius: [0, 3, 3, 0] },
          })),
        }],
      }}
      table={
        <DataTable
          headers={["Policy", title]}
          rows={policies.map((policy, index) => [policy, formatValue(values[index])])}
        />
      }
    />
  );
}

export function PolicyCurveChart({
  title,
  description,
  budgets,
  classical,
  hybrid,
  selected,
}: {
  title: string;
  description: string;
  budgets: number[];
  classical: number[];
  hybrid: number[];
  selected: number;
}) {
  const palette = getChartPalette(useThemeMode());
  const step = Math.max(1, Math.floor(budgets.length / 20));
  const axis = { axisLine: { lineStyle: { color: palette.axisLine } }, axisLabel: { color: palette.muted, fontSize: 11 }, nameTextStyle: { color: palette.muted, fontSize: 11 } };
  const line = (name: string, values: number[], color: string, type: string) => ({
    name, type: "line", step: "end", showSymbol: false, lineStyle: { width: 2, color, type }, itemStyle: { color },
    data: values.map((value, index) => [budgets[index], value]),
  });
  return (
    <Chart
      title={title}
      description={description}
      option={{
        legend: { top: 0, textStyle: { color: palette.text } },
        grid: { left: 52, right: 24, top: 40, bottom: 52 },
        tooltip: { trigger: "axis" },
        xAxis: { ...axis, type: "value", name: "Transactions reviewed", nameLocation: "middle", nameGap: 30, max: budgets.at(-1), splitLine: { show: false } },
        yAxis: { ...axis, type: "value", name: "Frauds caught", splitLine: { lineStyle: { color: palette.splitLine } } },
        series: [
          {
            ...line("XGBoost only", classical, palette.series[0], "solid"),
            markLine: { symbol: "none", label: { show: false }, lineStyle: { color: palette.muted, type: "dotted" }, data: [{ xAxis: budgets[selected] }] },
          },
          line("XGBoost + QSVM", hybrid, palette.series[3], "dashed"),
        ],
      }}
      table={
        <DataTable
          headers={["Reviewed", "XGBoost only", "XGBoost + QSVM"]}
          rows={budgets.flatMap((budget, index) => (index % step === 0 || index === selected ? [[budget, classical[index], hybrid[index]]] : []))}
        />
      }
    />
  );
}

export function LineBandChart({
  title,
  description,
  points,
  xLabel,
  yLabel,
}: {
  title: string;
  description: string;
  points: Point[];
  xLabel: string;
  yLabel: string;
}) {
  const theme = useThemeMode();
  const palette = getChartPalette(theme);
  const interval = points.length > 0 && points.every((point) => point.low != null && point.high != null);
  const xAxis = interval
    ? {
        type: "category",
        name: xLabel,
        boundaryGap: false,
        data: points.map((p) => p.x),
        axisLine: { lineStyle: { color: palette.axisLine } },
        axisLabel: { color: palette.muted, fontSize: 11 },
        nameTextStyle: { color: palette.muted, fontSize: 11 },
      }
    : {
        type: "value",
        name: xLabel,
        min: 0,
        max: 1,
        axisLine: { lineStyle: { color: palette.axisLine } },
        axisLabel: { color: palette.muted, fontSize: 11 },
        splitLine: { lineStyle: { color: palette.splitLine } },
        nameTextStyle: { color: palette.muted, fontSize: 11 },
      };
  const band = interval
    ? [
        {
          type: "line",
          stack: "interval",
          symbol: "none",
          lineStyle: { opacity: 0 },
          data: points.map((point) => point.low),
        },
        {
          type: "line",
          stack: "interval",
          symbol: "none",
          lineStyle: { opacity: 0 },
          areaStyle: { color: palette.series[0], opacity: 0.16 },
          data: points.map((point) => (point.high ?? 0) - (point.low ?? 0)),
        },
      ]
    : [];
  return (
    <Chart
      title={title}
      description={description}
      option={{
        tooltip: { trigger: "axis" },
        xAxis,
        grid: { left: 52, right: 86, bottom: 46, top: 40 },
        yAxis: {
          type: "value",
          name: yLabel,
          min: 0,
          max: 1,
          axisLine: { lineStyle: { color: palette.axisLine } },
          axisLabel: { color: palette.muted, fontSize: 11 },
          splitLine: { lineStyle: { color: palette.splitLine } },
          nameTextStyle: { color: palette.muted, fontSize: 11 },
        },
        series: [
          ...band,
          {
            type: "line",
            showSymbol: false,
            lineStyle: { width: 2, color: palette.series[0] },
            itemStyle: { color: palette.series[0] },
            data: points.map((p) => (interval ? p.y : [p.x, p.y])),
          },
        ],
      }}
      table={
        <DataTable
          headers={interval ? [xLabel, yLabel, "Lower", "Upper"] : [xLabel, yLabel]}
          rows={points.map((p) =>
            interval
              ? [p.x, p.y.toFixed(3), p.low?.toFixed(3), p.high?.toFixed(3)]
              : [p.x, p.y.toFixed(3)],
          )}
        />
      }
    />
  );
}

export function PRCurveChart({
  points,
  description = "Illustrative curve and interval.",
}: {
  points: Point[];
  description?: string;
}) {
  return (
    <LineBandChart
      title="Precision–recall"
      description={description}
      points={points}
      xLabel="Recall"
      yLabel="Precision"
    />
  );
}

export function HeatmapChart({
  matrix,
  classes,
  description = "Illustrative similarity scores for pairs of transactions.",
}: {
  matrix: number[][];
  classes?: readonly (0 | 1)[];
  description?: string;
}) {
  const [zoomColors, setZoomColors] = useState(false);
  const theme = useThemeMode();
  const palette = getChartPalette(theme);
  const indices = matrix.map((_, i) => i);
  const labeled = classes?.length === matrix.length && matrix.length > 0;
  const groups = labeled
    ? [
        { prefix: "G", label: "Genuine", rows: indices.filter((i) => classes[i] === 0) },
        { prefix: "F", label: "Fraud", rows: indices.filter((i) => classes[i] === 1) },
      ].filter((group) => group.rows.length > 0)
    : [{ prefix: "T", label: "Transaction", rows: indices }];
  const transactions = groups.flatMap(({ rows, prefix, label }) =>
    rows.map((row, i) => ({ row, id: `${prefix}${i + 1}`, label })),
  );
  const axes = transactions.map((transaction) => transaction.id);
  const tableTransactions = groups.flatMap(({ prefix }) =>
    transactions.filter((transaction) => transaction.id.startsWith(prefix)).slice(0, 8),
  );
  let sampleMin = 1;
  let sampleMax = 0;
  const points = transactions.flatMap(({ row }, y) =>
    transactions.map(({ row: column }, x) => {
      const value = matrix[row][column];
      sampleMin = Math.min(sampleMin, value);
      sampleMax = Math.max(sampleMax, value);
      return [x, y, value];
    }),
  );
  const canZoom = sampleMax > sampleMin && (sampleMin > 0 || sampleMax < 1);
  const detail = zoomColors && canZoom;
  const scaleMin = detail ? sampleMin : 0;
  const scaleMax = detail ? sampleMax : 1;
  const scaleValue = (value: number) => (detail ? value.toPrecision(4) : String(value));
  const axisName = { color: palette.text, fontSize: 11 };
  return (
    <Chart
      title={labeled ? "Class-sorted kernel" : "Transaction similarity kernel"}
      description={description}
      legend={
        <div className="my-3 space-y-2 rounded-xs border border-rule bg-elevated px-3 py-2.5 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-medium text-ink">Transaction labels</span>
            {groups.map(({ prefix, label, rows }) => (
              <span key={prefix}>
                <strong className="font-mono text-ink">
                  {prefix}1{rows.length > 1 ? `–${prefix}${rows.length}` : ""}
                </strong>{" "}
                {label}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <div className="min-w-36 flex-1">
              <p className="mb-1 font-medium text-ink">Kernel similarity scale</p>
              <div
                aria-hidden="true"
                className="h-2 rounded-sm"
                style={{ background: `linear-gradient(to right, ${palette.heatmap.join(", ")})` }}
              />
              <div className="mt-1 flex justify-between gap-2 font-mono text-[10px]">
                <span>{scaleValue(scaleMin)} · Lower similarity</span>
                <span>{scaleValue(scaleMax)} · Higher similarity</span>
              </div>
            </div>
            {canZoom && (
              <label className="shrink-0">
                Color scale
                <select
                  className="text-xs"
                  value={detail ? "detail" : "full"}
                  onChange={(event) => setZoomColors(event.target.value === "detail")}
                >
                  <option value="full">Full scale (0–1)</option>
                  <option value="detail">Zoom to sample range</option>
                </select>
              </label>
            )}
          </div>
          <p className="m-0">
            Each cell compares the row and column transactions. Diagonal cells compare a transaction
            with itself. Hover to see the similarity value.
            {tableTransactions.length < transactions.length && " The data table shows the first eight transactions per group."}
          </p>
        </div>
      }
      option={{
        grid: { left: 64, right: 14, bottom: 52, top: 14 },
        xAxis: {
          type: "category",
          data: axes,
          name: "Column transaction",
          nameLocation: "middle",
          nameGap: 29,
          nameTextStyle: axisName,
          axisLine: { lineStyle: { color: palette.axisLine } },
          axisLabel: { color: palette.muted, fontSize: 10 },
        },
        yAxis: {
          type: "category",
          data: axes,
          inverse: true,
          name: "Row transaction",
          nameLocation: "middle",
          nameGap: 39,
          nameTextStyle: axisName,
          axisLine: { lineStyle: { color: palette.axisLine } },
          axisLabel: { color: palette.muted, fontSize: 10 },
        },
        visualMap: {
          min: scaleMin,
          max: scaleMax,
          show: false,
          inRange: { color: palette.heatmap },
        },
        tooltip: {
          trigger: "item",
          renderMode: "richText",
          formatter: ({ value: [x, y, similarity] }: { value: [number, number, number] }) => {
            const row = transactions[y];
            const column = transactions[x];
            return `${row.id} (${row.label}) × ${column.id} (${column.label})\nSimilarity ${similarity.toFixed(4)}`;
          },
        },
        series: [{ type: "heatmap", data: points }],
      }}
      table={
        <DataTable
          headers={["Row / column", ...tableTransactions.map(({ id }) => id)]}
          rows={tableTransactions.map(({ row, id }) => [
            id,
            ...tableTransactions.map(({ row: column }) => matrix[row][column].toFixed(4)),
          ])}
        />
      }
    />
  );
}
