import type { ComponentProps } from "react";
import { cn } from "./utils";

export type BadgeTone = "default" | "accent" | "stub" | "live" | "ok" | "warn" | "danger" | "info";

const toneClasses: Record<BadgeTone, string> = {
  default: "bg-elevated text-muted border-rule-strong",
  accent: "bg-wash text-accent border-[var(--nc-wash-border)]",
  stub: "bg-[var(--nc-stub-bg)] text-[var(--nc-stub-ink)] border-[var(--nc-stub-border)]",
  live: "bg-[var(--nc-live-bg)] text-[var(--nc-live-ink)] border-[var(--nc-live-border)]",
  ok: "bg-[var(--nc-ok-bg)] text-ok border-ok/35",
  warn: "bg-[var(--nc-warn-bg)] text-warn border-warn/35",
  danger: "bg-[var(--nc-danger-bg)] text-danger border-danger/35",
  info: "bg-[var(--nc-info-bg)] text-info border-info/35",
};

export function Badge({
  tone = "default",
  className,
  ...props
}: ComponentProps<"span"> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xs border px-2 py-0.5 font-mono text-[11px] font-medium tracking-[0.06em] uppercase whitespace-nowrap",
        toneClasses[tone],
        className,
      )}
      {...props}
    />
  );
}

export type ModelFamily = "classical" | "quantum" | "hqnn" | "cascade";

const familyConfig: Record<ModelFamily, { label: string; symbol: string; colorVar: string }> = {
  classical: { label: "Classical", symbol: "●", colorVar: "var(--nc-model-classical)" },
  quantum: { label: "Quantum", symbol: "◆", colorVar: "var(--nc-model-quantum)" },
  hqnn: { label: "Hybrid NN", symbol: "▲", colorVar: "var(--nc-model-hqnn)" },
  cascade: { label: "Cascade", symbol: "■", colorVar: "var(--nc-model-cascade)" },
};

export function ModelBadge({
  family,
  label,
  className,
}: {
  family: ModelFamily;
  label?: string;
  className?: string;
}) {
  const cfg = familyConfig[family];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xs border border-rule-strong bg-elevated px-2 py-0.5 font-mono text-[11px] font-medium tracking-[0.04em] text-ink whitespace-nowrap",
        className,
      )}
    >
      <span aria-hidden="true" style={{ color: cfg.colorVar }} className="text-[10px] leading-none">
        {cfg.symbol}
      </span>
      <span>{label ?? cfg.label}</span>
    </span>
  );
}
