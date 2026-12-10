"use client";

import { useScrollReveal } from "@/components/landing/use-reveal";
import { Badge } from "@/components/ui/badge";
import { LANDING_SCENARIOS, ROUTE_LABELS } from "@/content/landing-scenarios";
import { percent } from "@/lib/format";

const steps = [
  {
    code: "01",
    title: "Screen every transaction",
    body: "XGBoost evaluates all 29 ULB predictors (V1–V28 and Amount) to produce a calibrated classical fraud score in sub-millisecond time.",
    routeTag: "classical_only",
  },
  {
    code: "02",
    title: "Find the uncertain band",
    body: "Clear low-risk and high-risk transactions stay on the classical path. Cases inside the inclusive validation-selected band are queued for a second opinion.",
    routeTag: "Band gate",
  },
  {
    code: "03",
    title: "Ask the quantum model",
    body: "Eight PCA-reduced features map to rotation angles in [0, π]. A fitted QSVM on an exact classical simulator computes kernel similarity within a time budget.",
    routeTag: "quantum_rescored",
  },
  {
    code: "04",
    title: "Decide and explain",
    body: "A frozen cost policy chooses Clear or Review, falls back to classical_fallback on timeout or error, and records TreeSHAP plus nearest support matches.",
    routeTag: "classical_fallback",
  },
] as const;

export function HowItWorksSection() {
  const { ref, visible } = useScrollReveal();

  return (
    <section id="how-it-works" className="border-b border-[var(--nc-landing-rule)]">
      <div
        ref={ref}
        data-visible={visible}
        className="nc-rail nc-reveal"
      >
        <div className="border-b border-[var(--nc-landing-rule)] px-4 py-8 sm:px-8">
          <p className="nc-eyebrow text-accent mb-2">02 · How the cascade routes</p>
          <h2 className="font-mono text-2xl sm:text-3xl font-medium tracking-tight text-ink m-0">
            Selective second opinions under a strict latency and cost budget.
          </h2>
        </div>

        {/* 4-column architectural grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 px-4 py-6 sm:px-8 border-b border-[var(--nc-landing-rule)]">
          {steps.map((step) => (
            <article key={step.code} className="border border-[var(--nc-landing-rule)] bg-[var(--nc-landing-card)] p-5 rounded-xs flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="nc-eyebrow text-accent">Step {step.code}</span>
                  <span className="font-mono text-[10px] text-subtle">{step.routeTag}</span>
                </div>
                <h3 className="font-mono text-sm font-semibold text-ink m-0 mb-2">{step.title}</h3>
                <p className="text-[13px] leading-relaxed text-muted m-0">{step.body}</p>
              </div>
              <div className="h-px w-full bg-[var(--nc-landing-rule)]" aria-hidden="true" />
            </article>
          ))}
        </div>

        {/* Equivalent static list of all 5 card scenarios for screen readers & non-animated browsing */}
        <div className="px-4 py-8 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h3 className="nc-eyebrow text-muted m-0">
              Illustrative routing scenarios (static reference matching the hero stack)
            </h3>
            <span className="font-mono text-[11px] text-subtle">
              Synthetic examples · not measured benchmark outputs
            </span>
          </div>
          <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-5 p-0 m-0 list-none">
            {LANDING_SCENARIOS.map((item, idx) => (
              <li
                key={item.id}
                className="border border-[var(--nc-landing-rule)] bg-[var(--nc-landing-card)] p-3.5 rounded-xs flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-mono text-[11px] text-accent">0{idx + 1}</span>
                    <Badge tone={item.decision === "review" ? "danger" : "ok"} className="text-[10px]">
                      {item.decision === "review" ? "Review" : "Clear"}
                    </Badge>
                  </div>
                  <div className="font-mono text-xs font-semibold text-ink">{item.title}</div>
                  <p className="mt-1 mb-0 text-xs text-muted leading-snug">{item.summary}</p>
                </div>
                <div className="border-t border-[var(--nc-landing-rule)] pt-2 font-mono text-[10.5px] text-subtle tabular-nums">
                  <div>
                    Classical {percent.format(item.classicalScore)} ·{" "}
                    {item.quantumScore != null ? `QSVM ${percent.format(item.quantumScore)}` : item.quantumStatus}
                  </div>
                  <div className="text-ink mt-0.5">
                    {ROUTE_LABELS[item.route]} ({item.route})
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
