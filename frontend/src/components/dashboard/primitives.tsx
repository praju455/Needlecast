import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/utils";
import { count, percent } from "@/lib/format";

export interface KpiItem {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  accent?: boolean;
}

export function KpiStrip({
  items,
  columns = 4,
  className,
}: {
  items: KpiItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}) {
  const colsClass =
    columns === 2
      ? "sm:grid-cols-2"
      : columns === 3
        ? "sm:grid-cols-3"
        : "sm:grid-cols-2 lg:grid-cols-4";

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-px border border-rule bg-rule",
        colsClass,
        className,
      )}
    >
      {items.map((item) => (
        <div key={item.label} className="flex flex-col justify-between gap-2 bg-surface p-4 sm:p-5">
          <span className="nc-eyebrow text-muted">{item.label}</span>
          <strong
            className={cn(
              "font-mono text-[1.45rem] sm:text-[1.65rem] font-medium leading-none tracking-[-0.02em] tabular-nums",
              item.accent ? "text-accent" : "text-ink",
            )}
          >
            {item.value}
          </strong>
          {item.hint && <span className="text-[12px] text-muted leading-snug">{item.hint}</span>}
        </div>
      ))}
    </div>
  );
}

export interface PipelineStep {
  code: string;
  title: string;
  summary: string;
  metricLabel: string;
  metricValue: string;
  href: string;
  tag: string;
  active?: boolean;
}

export function PipelineFlow({ steps }: { steps: PipelineStep[] }) {
  return (
    <Card className="p-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-elevated px-4 py-3 sm:px-5">
        <div>
          <span className="nc-eyebrow text-accent">System blueprint</span>
          <h2 className="mt-1 font-sans text-[15px] font-medium text-ink">
            End-to-end decision cascade
          </h2>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
          Click any stage to inspect evidence →
        </span>
      </div>
      <div className="grid grid-cols-1 gap-px bg-rule md:grid-cols-5">
        {steps.map((step) => (
          <Link
            key={step.code}
            href={step.href}
            className={cn(
              "group flex flex-col justify-between gap-3 bg-surface p-4 no-underline transition-colors hover:bg-elevated",
              step.active && "bg-wash/40",
            )}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-subtle whitespace-nowrap">
                  {step.code}
                </span>
                <span className="border border-rule bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-muted whitespace-nowrap shrink-0 group-hover:border-accent group-hover:text-accent">
                  {step.tag}
                </span>
              </div>
              <h3 className="font-sans text-[13.5px] font-medium text-ink group-hover:text-accent">
                {step.title}
              </h3>
              <p className="m-0 text-[12px] leading-relaxed text-muted">{step.summary}</p>
            </div>
            <div className="border-t border-rule pt-2.5 flex items-baseline justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                {step.metricLabel}
              </span>
              <span className="font-mono text-[12px] font-medium text-ink tabular-nums">
                {step.metricValue}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </Card>
  );
}

export interface TimelineSplit {
  window: string;
  rows: number;
  fraud: number;
  span?: string;
}

export function SplitTimeline({ splits }: { splits: TimelineSplit[] }) {
  const total = Math.max(
    1,
    splits.reduce((acc, item) => acc + item.rows, 0),
  );
  const colors = [
    "bg-[var(--nc-accent)]/20 border-[var(--nc-accent)]/50",
    "bg-[var(--nc-warn)]/20 border-[var(--nc-warn)]/50",
    "bg-[var(--nc-ok)]/20 border-[var(--nc-ok)]/50",
  ];
  const dots = ["bg-accent", "bg-warn", "bg-ok"];

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <span className="nc-eyebrow text-muted">Chronological partition</span>
          <h2 className="mt-1 font-sans text-[15px] font-medium text-ink">
            Time-ordered train, validation, and held-out windows
          </h2>
        </div>
        <span className="font-mono text-xs text-muted tabular-nums">
          Total: {count.format(total)} rows
        </span>
      </div>

      <div
        role="img"
        aria-label={`Chronological split proportions across ${splits.map((s) => `${s.window} ${percent.format(s.rows / total)}`).join(", ")}`}
        className="flex h-8 w-full gap-1 border border-rule bg-elevated p-1"
      >
        {splits.map((split, index) => {
          const share = (split.rows / total) * 100;
          return (
            <div
              key={split.window}
              style={{ width: `${Math.max(8, share)}%` }}
              title={`${split.window}: ${count.format(split.rows)} rows (${percent.format(split.rows / total)}), ${count.format(split.fraud)} fraud`}
              className={cn(
                "flex items-center justify-between border px-2 font-mono text-[10.5px] text-ink overflow-hidden whitespace-nowrap",
                colors[index % colors.length],
              )}
            >
              <span className="font-medium truncate">{split.window}</span>
              <span className="hidden sm:inline text-muted tabular-nums">
                {percent.format(split.rows / total)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-px border border-rule bg-rule sm:grid-cols-3">
        {splits.map((split, index) => (
          <div key={split.window} className="bg-surface px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className={cn("h-2 w-2 shrink-0", dots[index % dots.length])} aria-hidden="true" />
              <div className="min-w-0">
                <div className="font-mono text-xs font-medium text-ink">{split.window}</div>
                {split.span && (
                  <div className="font-mono text-[10.5px] text-muted truncate">{split.span}</div>
                )}
              </div>
            </div>
            <div className="text-right font-mono text-xs tabular-nums shrink-0">
              <div className="text-ink">{count.format(split.rows)}</div>
              <div className="text-[10.5px] text-muted">{count.format(split.fraud)} fraud</div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function ConfusionGrid({
  title,
  tp,
  fp,
  fn,
  tn,
}: {
  title: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}) {
  const alerts = tp + fp;
  const totalFraud = tp + fn;
  const alertPrecision = alerts > 0 ? tp / alerts : 0;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <span className="nc-eyebrow text-muted">Operational outcomes</span>
          <h3 className="mt-1 font-sans text-[15px] font-medium text-ink">{title}</h3>
        </div>
        <span className="font-mono text-xs text-muted tabular-nums">
          {count.format(alerts)} alerts ({percent.format(alertPrecision)} precision)
        </span>
      </div>
      <div className="grid grid-cols-2 gap-px border border-rule bg-rule">
        <div className="bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-ok">
            Caught fraud · TP
          </div>
          <div className="mt-1 font-mono text-xl font-medium text-ink tabular-nums">
            {count.format(tp)}
          </div>
          <div className="mt-0.5 text-[11.5px] text-muted">
            of {count.format(totalFraud)} actual frauds flagged
          </div>
        </div>
        <div className="bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-warn">
            False alarms · FP
          </div>
          <div className="mt-1 font-mono text-xl font-medium text-ink tabular-nums">
            {count.format(fp)}
          </div>
          <div className="mt-0.5 text-[11.5px] text-muted">
            legitimate payments sent to review
          </div>
        </div>
        <div className="bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-danger">
            Missed fraud · FN
          </div>
          <div className="mt-1 font-mono text-xl font-medium text-ink tabular-nums">
            {count.format(fn)}
          </div>
          <div className="mt-0.5 text-[11.5px] text-muted">
            fraudulent charges cleared at threshold
          </div>
        </div>
        <div className="bg-surface p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            Correct clears · TN
          </div>
          <div className="mt-1 font-mono text-xl font-medium text-ink tabular-nums">
            {count.format(tn)}
          </div>
          <div className="mt-0.5 text-[11.5px] text-muted">
            legitimate charges cleared without friction
          </div>
        </div>
      </div>
    </Card>
  );
}

export function MeterBar({
  label,
  valueLabel,
  fraction,
  tone = "accent",
}: {
  label: ReactNode;
  valueLabel: ReactNode;
  fraction: number;
  tone?: "accent" | "ok" | "warn" | "danger";
}) {
  const clamped = Math.max(0, Math.min(1, fraction));
  const fillClass =
    tone === "ok"
      ? "bg-ok"
      : tone === "warn"
        ? "bg-warn"
        : tone === "danger"
          ? "bg-danger"
          : "bg-accent";
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-mono text-ink truncate">{label}</span>
        <span className="font-mono text-muted tabular-nums shrink-0">{valueLabel}</span>
      </div>
      <div className="h-1.5 w-full bg-elevated border border-rule overflow-hidden">
        <div
          style={{ width: `${(clamped * 100).toFixed(1)}%` }}
          className={cn("h-full transition-[width] duration-300", fillClass)}
        />
      </div>
    </div>
  );
}
