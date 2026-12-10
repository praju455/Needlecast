import type { ThemeMode } from "./theme";

export type ChartPalette = {
  text: string;
  muted: string;
  axisLine: string;
  splitLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  series: [string, string, string, string];
  heatmap: [string, string, string];
};

export function getChartPalette(theme: ThemeMode): ChartPalette {
  if (theme === "light") {
    return {
      text: "#112027",
      muted: "#465d67",
      axisLine: "#b4c6cd",
      splitLine: "#e3ecee",
      tooltipBg: "#ffffff",
      tooltipBorder: "#b4c6cd",
      series: ["#066d59", "#0369a1", "#6d28d9", "#b45309"],
      heatmap: ["#eef4f6", "#45b8a2", "#064e40"],
    };
  }
  return {
    text: "#edf4f5",
    muted: "#93aab1",
    axisLine: "#2c3f4b",
    splitLine: "#162128",
    tooltipBg: "#0b1116",
    tooltipBorder: "#2c3f4b",
    series: ["#2dd4bf", "#38bdf8", "#a78bfa", "#fbbf24"],
    heatmap: ["#0b1318", "#0d7a68", "#5eead4"],
  };
}

export function buildChartThemeOption(theme: ThemeMode) {
  const p = getChartPalette(theme);
  return {
    animation: false,
    aria: { enabled: true },
    backgroundColor: "transparent",
    color: p.series,
    textStyle: {
      color: p.text,
      fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
    },
    tooltip: {
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      borderWidth: 1,
      textStyle: { color: p.text, fontSize: 12 },
    },
    axisPointer: {
      lineStyle: { color: p.muted },
    },
  };
}

export const MODEL_MARKER_SHAPES = {
  classical: "circle",
  quantum: "diamond",
  hqnn: "triangle",
  cascade: "rect",
} as const;
