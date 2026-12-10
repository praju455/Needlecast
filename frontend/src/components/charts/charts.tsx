"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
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
}: {
  title: string;
  description: string;
  option: Record<string, unknown>;
  table: ReactNode;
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
            style={{ height: "300px", width: "100%" }}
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
  description = "Synthetic pairwise similarities from 0 to 1. The table samples the first eight rows and columns.",
  tableSize = 8,
}: {
  matrix: number[][];
  description?: string;
  tableSize?: number;
}) {
  const theme = useThemeMode();
  const palette = getChartPalette(theme);
  const axes = matrix.map((_, i) => i);
  const values = matrix.flatMap((row, y) => row.map((value, x) => [x, y, value]));
  const sample = matrix.slice(0, tableSize).map((row) => row.slice(0, tableSize));
  return (
    <Chart
      title="Class-sorted kernel"
      description={description}
      option={{
        grid: { left: 42, right: 32, bottom: 40, top: 16 },
        xAxis: {
          type: "category",
          data: axes,
          axisLine: { lineStyle: { color: palette.axisLine } },
          axisLabel: { color: palette.muted, fontSize: 10 },
        },
        yAxis: {
          type: "category",
          data: axes,
          axisLine: { lineStyle: { color: palette.axisLine } },
          axisLabel: { color: palette.muted, fontSize: 10 },
        },
        visualMap: {
          min: 0,
          max: 1,
          show: false,
          inRange: { color: palette.heatmap },
        },
        tooltip: {},
        series: [{ type: "heatmap", data: values }],
      }}
      table={
        <DataTable
          headers={["Row", ...axes.slice(0, tableSize).map(String)]}
          rows={sample.map((row, i) => [i, ...row])}
        />
      }
    />
  );
}
