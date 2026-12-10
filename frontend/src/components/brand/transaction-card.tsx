"use client";

import { NeedlecastMark } from "@/components/brand/mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/utils";
import {
  ROUTE_LABELS,
  type DecisionCode,
  type RouteCode,
} from "@/content/landing-scenarios";
import { inr, percent } from "@/lib/format";

export interface TransactionCardProps {
  title: string;
  cardLast4: string;
  cardholder?: string;
  amountInr?: number | null;
  merchantCategory?: string;
  timestamp?: string;
  classicalScore: number;
  bandStatus: string;
  quantumScore: number | null;
  quantumStatus: string;
  decision: DecisionCode;
  route: RouteCode;
  fallbackReason?: string | null;
  illustrative?: boolean;
  bundleId?: string;
  tone?: "clear" | "borderline" | "high" | "fallback" | "boundary";
  onRunLive?: () => void;
  liveBusy?: boolean;
  liveError?: string | null;
  compact?: boolean;
  className?: string;
}

const surfaceGradients: Record<NonNullable<TransactionCardProps["tone"]>, string> = {
  clear:
    "bg-[linear-gradient(135deg,#071318_0%,#0c2529_55%,#10393b_100%)] border-[#2dd4bf]/30",
  borderline:
    "bg-[linear-gradient(135deg,#09121a_0%,#0e2a32_52%,#144d47_100%)] border-[#2dd4bf]/55",
  high:
    "bg-[linear-gradient(135deg,#180c11_0%,#291219_56%,#3d1922_100%)] border-[#f87171]/40",
  fallback:
    "bg-[linear-gradient(135deg,#171209_0%,#29200e_54%,#3c2e14_100%)] border-[#fbbf24]/45",
  boundary:
    "bg-[linear-gradient(135deg,#0b1320_0%,#11263c_54%,#134057_100%)] border-[#38bdf8]/45",
};

function CardChipSvg() {
  return (
    <svg viewBox="0 0 38 28" className="h-6 w-8 sm:h-7 sm:w-9" fill="none" aria-hidden="true">
      <rect x="0.75" y="0.75" width="36.5" height="26.5" rx="4.25" fill="rgba(226, 240, 238, 0.14)" stroke="rgba(226, 240, 238, 0.45)" strokeWidth="1.2" />
      <path d="M12 1v26M26 1v26M1 9.5h11M1 18.5h11M26 9.5h11M26 18.5h11M12 14h14" stroke="rgba(226, 240, 238, 0.35)" strokeWidth="1" />
    </svg>
  );
}

function ContactlessSvg() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 text-white/65" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M5.5 13.5a5 5 0 0 0 0-7" />
      <path d="M8.5 15.2a8 8 0 0 0 0-10.4" />
      <path d="M11.5 16.8a11 11 0 0 0 0-13.6" />
    </svg>
  );
}

export function TransactionCard({
  title,
  cardLast4,
  cardholder = "SYNTHETIC CARDHOLDER",
  amountInr,
  merchantCategory = "Simulated transaction",
  timestamp = "Live trace",
  classicalScore,
  bandStatus,
  quantumScore,
  quantumStatus,
  decision,
  route,
  fallbackReason,
  illustrative = true,
  bundleId,
  tone = "borderline",
  onRunLive,
  liveBusy = false,
  liveError,
  compact = false,
  className,
}: TransactionCardProps) {
  const decisionTone = decision === "review" ? "danger" : "ok";
  const routeTone =
    route === "quantum_rescored" ? "accent" : route === "classical_fallback" ? "warn" : "info";

  return (
    <article
      className={cn(
        "overflow-hidden rounded-[var(--nc-radius-card)] border text-[#eef5f6] shadow-[var(--nc-shadow-lg)] select-none",
        surfaceGradients[tone],
        className,
      )}
    >
      {/* Payment card face (~3.37 : 2.125 proportion) */}
      <div
        className={cn(
          "relative flex flex-col justify-between p-4 sm:p-5",
          compact ? "min-h-[170px]" : "aspect-[3.37/2.125]",
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.22) 0.75px, transparent 0.75px)",
            backgroundSize: "6px 6px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl"
        />

        {/* Top row: chip + contactless | Needlecast mark */}
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CardChipSvg />
            <ContactlessSvg />
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-white/70">
              {title}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[#5eead4]">
            <NeedlecastMark className="h-5 w-5" />
            <span className="font-mono text-[11px] font-semibold tracking-wider text-white/90">
              NC
            </span>
          </div>
        </div>

        {/* Middle: masked PAN + amount */}
        <div className="relative my-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="font-mono text-[13px] sm:text-[15px] tracking-[0.18em] text-white/95 tabular-nums">
              •••• •••• •••• {cardLast4}
            </div>
            <div className="mt-1 font-mono text-[10px] tracking-[0.12em] uppercase text-white/60">
              {cardholder}
            </div>
          </div>
          {amountInr != null && (
            <div className="text-right">
              <div className="font-mono text-lg sm:text-xl font-semibold tracking-tight text-white tabular-nums">
                {inr.format(amountInr)}
              </div>
              <div className="text-[11px] text-white/65">{merchantCategory}</div>
            </div>
          )}
        </div>

        {/* Bottom face line: timestamp + illustrative / bundle disclosure */}
        <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-2 font-mono text-[10px] text-white/70">
          <span>{timestamp}</span>
          <span>
            {bundleId
              ? `Live bundle · ${bundleId}`
              : illustrative
                ? "Illustrative transaction, not measured"
                : "Synthetic payload"}
          </span>
        </div>
      </div>

      {/* Compact route & scoring strip */}
      <div className="border-t border-white/14 bg-[#05080b]/92 px-4 py-3 text-xs text-[#edf4f5]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={routeTone} className="border-white/20 bg-white/8 text-[10px]">
              <span>{ROUTE_LABELS[route]}</span>
              <span className="text-white/55">· {route}</span>
            </Badge>
          </div>
          <Badge tone={decisionTone} className="text-[10px]">
            {decision === "review" ? "Review" : "Clear"}
          </Badge>
        </div>

        <dl className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
          <div>
            <dt className="text-[10px] uppercase tracking-[0.08em] text-white/55">Classical</dt>
            <dd className="mt-0.5 font-semibold text-white">{percent.format(classicalScore)}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-[0.08em] text-white/55">Band check</dt>
            <dd className="mt-0.5 truncate text-white/85" title={bandStatus}>{bandStatus}</dd>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-[0.08em] text-white/55">Quantum</dt>
            <dd className="mt-0.5 font-semibold text-[#5eead4]">
              {quantumScore != null ? percent.format(quantumScore) : quantumStatus}
            </dd>
          </div>
        </dl>

        {fallbackReason && (
          <p className="mt-2 mb-0 font-mono text-[10.5px] text-[#fcd34d]">
            Fallback: {fallbackReason} — classical policy applied
          </p>
        )}

        {onRunLive && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
            <Button
              variant="heroLight"
              size="sm"
              onClick={onRunLive}
              disabled={liveBusy}
              className="h-7 px-2.5 text-[11px] font-mono"
            >
              {liveBusy ? "Scoring live…" : "Run this on the live model"}
            </Button>
            {liveError && <span className="font-mono text-[10px] text-[#f87171]">{liveError}</span>}
          </div>
        )}
      </div>
    </article>
  );
}
