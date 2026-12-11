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
      text: "#1b1c20",
      muted: "#5a5b65",
      axisLine: "#dcdce2",
      splitLine: "#e8e8ec",
      tooltipBg: "#ffffff",
      tooltipBorder: "#dcdce2",
      series: ["#1745f0", "#1f7a50", "#6d28d9", "#8f6106"],
      heatmap: ["#eef2fd", "#6489fb", "#0d2b9c"],
    };
  }
  return {
    text: "#ffffff",
    muted: "#a4a7b5",
    axisLine: "#2d303d",
    splitLine: "#1e2029",
    tooltipBg: "#0b0c0e",
    tooltipBorder: "#2d303d",
    series: ["#6b8eff", "#4cc38a", "#a78bfa", "#eab308"],
    heatmap: ["#0b0c0e", "#1745f0", "#9bb4ff"],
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
      fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, sans-serif",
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
