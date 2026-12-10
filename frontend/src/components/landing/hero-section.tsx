"use client";

import { useState } from "react";
import { CardSwap, type CardSwapItem } from "@/components/brand/card-swap";
import { TransactionCard } from "@/components/brand/transaction-card";
import { demoCases } from "@/components/scoring/demo-cases";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/ui/icons";
import { LANDING_SCENARIOS } from "@/content/landing-scenarios";
import { score, type PublishedRun, type ScoreResponse } from "@/lib/api";

const trustChips = [
  "ULB benchmark",
  "Chronological splits",
  "Simulator-first",
  "No raw data stored",
] as const;

export function HeroSection({ activeRun }: { activeRun: PublishedRun | undefined }) {
  const [liveResult, setLiveResult] = useState<ScoreResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  async function runBorderlineLive() {
    if (!activeRun || liveBusy) return;
    setLiveBusy(true);
    setLiveError(null);
    try {
      const borderline = demoCases[1];
      const payload = Object.fromEntries(
        borderline.features.map((value, index) => [`V${index + 1}`, value]),
      );
      const response = await score({
        feature_schema_id: activeRun.feature_schema_id,
        transaction: { ...payload, Amount: 42.5 },
        explain: false,
        mode: "live",
      });
      setLiveResult(response);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Live scoring failed.");
    } finally {
      setLiveBusy(false);
    }
  }

  const cardItems: CardSwapItem[] = LANDING_SCENARIOS.map((scenario) => ({
    id: scenario.id,
    label: scenario.title,
    render: (isFront) => {
      if (scenario.canRunLive && liveResult) {
        return (
          <TransactionCard
            title="Borderline · live model trace"
            cardLast4={scenario.cardLast4}
            cardholder={scenario.cardholder}
            amountInr={42.5}
            merchantCategory="Demo ULB vector"
            timestamp="Live scoring call"
            classicalScore={liveResult.classical.score}
            bandStatus={
              liveResult.route === "quantum_rescored"
                ? "Inside band"
                : liveResult.route === "classical_fallback"
                  ? "Fallback path"
                  : "Outside band"
            }
            quantumScore={liveResult.quantum?.score ?? null}
            quantumStatus={
              liveResult.quantum
                ? `${(liveResult.quantum.score * 100).toFixed(1)}%`
                : liveResult.fallback_reason ?? "Skipped"
            }
            decision={liveResult.decision}
            route={liveResult.route}
            fallbackReason={liveResult.fallback_reason}
            illustrative={false}
            bundleId={liveResult.bundle_id}
            tone="borderline"
            onRunLive={isFront && activeRun ? () => void runBorderlineLive() : undefined}
            liveBusy={liveBusy}
            liveError={liveError}
          />
        );
      }

      return (
        <TransactionCard
          title={scenario.title}
          cardLast4={scenario.cardLast4}
          cardholder={scenario.cardholder}
          amountInr={scenario.amountInr}
          merchantCategory={scenario.merchantCategory}
          timestamp={scenario.timestamp}
          classicalScore={scenario.classicalScore}
          bandStatus={scenario.bandStatus}
          quantumScore={scenario.quantumScore}
          quantumStatus={scenario.quantumStatus}
          decision={scenario.decision}
          route={scenario.route}
          fallbackReason={scenario.fallbackReason}
          illustrative={scenario.illustrative}
          tone={scenario.tone}
          onRunLive={
            isFront && scenario.canRunLive && activeRun ? () => void runBorderlineLive() : undefined
          }
          liveBusy={liveBusy}
          liveError={liveError}
        />
      );
    },
  }));

  return (
    <section className="nc-dither-band border-b border-rule">
      <div className="nc-rail nc-crosshair-row px-4 py-14 sm:px-8 sm:py-20 lg:py-24">
        <span className="nc-crosshair-tl" aria-hidden="true" />
        <span className="nc-crosshair-tr" aria-hidden="true" />

        <div className="relative z-10 grid items-center gap-12 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
          <div className="min-w-0">
            <p className="nc-eyebrow text-[#5eead4] mb-4">
              Hybrid classical–quantum fraud cascade · QSVM on simulator
            </p>
            <h1 className="font-mono text-[clamp(2rem,4.6vw,3.75rem)] font-medium leading-[1.06] tracking-[-0.025em] text-[#f4f9fa] m-0">
              Give uncertain transactions a second opinion.
            </h1>
            <p className="mt-5 max-w-xl text-[15px] sm:text-base leading-relaxed text-[#b7cbd1]">
              XGBoost screens every transaction, and a quantum support vector machine running on an
              exact classical simulator re-scores only cases inside a validation-selected uncertainty
              band under a cost-based review policy.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink href="/overview" variant="heroLight" size="lg" ticks>
                <span>Open dashboard</span>
                <ArrowRightIcon className="h-4 w-4" />
              </ButtonLink>
              <a
                href="#how-it-works"
                className="nc-tick-btn inline-flex h-11 items-center justify-center rounded-xs border border-white/25 bg-[#05080b]/90 px-5 text-sm font-medium text-[#eef5f6] no-underline shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors hover:border-[#2dd4bf]/70 hover:bg-[#091318]"
              >
                <span className="nc-tick nc-tick-tl" aria-hidden="true" />
                <span className="nc-tick nc-tick-tr" aria-hidden="true" />
                <span className="nc-tick nc-tick-bl" aria-hidden="true" />
                <span className="nc-tick nc-tick-br" aria-hidden="true" />
                See how it works
              </a>
            </div>

            <ul
              aria-label="Methodology guarantees"
              className="mt-8 flex flex-wrap gap-2 p-0 list-none"
            >
              {trustChips.map((chip) => (
                <li
                  key={chip}
                  className="rounded-xs border border-white/15 bg-[#05080b]/70 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[#c7d9de]"
                >
                  {chip}
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0">
            <CardSwap
              items={cardItems}
              width={400}
              cardDistance={22}
              verticalDistance={22}
              delay={4400}
              skewAmount={-3}
              easing="elastic"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
