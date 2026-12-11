import Link from "next/link";
import { NeedlecastMark } from "@/components/brand/mark";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon } from "@/components/ui/icons";

const layers = [
  { stage: "01 · Intake", detail: "Chronological splits & checksums", stack: "Python · Pydantic" },
  { stage: "02 · Screen", detail: "Full-stream XGBoost calibration", stack: "XGBoost · scikit-learn" },
  { stage: "03 · Re-score", detail: "8-qubit angle PCA + QSVM fidelity", stack: "NumPy · Qiskit simulator" },
  { stage: "04 · Decide", detail: "Cost threshold + TreeSHAP + fallback", stack: "FastAPI · SQLite / PostgreSQL" },
  { stage: "05 · Observe", detail: "Unified workspace & trace cards", stack: "Next.js 16 · ECharts" },
] as const;

const methodologyChecks = [
  "Strict chronological splits (training, validation, held-out test)",
  "Imputers, PCA reducers, and angle bounds fitted on training folds only",
  "Matched 2,000-row baselines alongside full-data XGBoost",
  "Frozen validation-selected thresholds evaluated once on held-out test",
  "Five-seed reproducibility with SHA-256 artifact manifests",
] as const;

const limitations = [
  "Quantum stages execute on exact classical statevector simulators, not QPU hardware",
  "Evaluated primarily on one historical benchmark (ULB Credit Card Fraud)",
  "Single held-out chronological window across five training seeds",
  "Research prototype designed for decision analysis, not live payment blocking",
] as const;

export function ArchitectureAndTrustSection() {
  return (
    <>
      {/* Under the hood */}
      <section id="under-the-hood" className="border-b border-rule bg-canvas">
        <div className="nc-rail nc-crosshair-row px-4 py-14 sm:px-8">
          <span className="nc-crosshair-tl" aria-hidden="true" />
          <span className="nc-crosshair-tr" aria-hidden="true" />

          <p className="nc-eyebrow text-accent mb-2">06 · Under the hood</p>
          <h2 className="font-sans text-3xl sm:text-4xl font-medium leading-[1.02] tracking-[-0.055em] text-ink m-0 mb-3">
            One validated bundle per scoring request.
          </h2>
          <p className="text-sm text-muted max-w-2xl mb-8">
            The FastAPI service loads an immutable model bundle manifest and executes the classical
            screen, optional QSVM simulator step, and deterministic fallback policy in a single
            versioned trace.
          </p>

          <div className="grid gap-px border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-5">
            {layers.map((layer) => (
              <div key={layer.stage} className="bg-surface p-4 flex flex-col justify-between gap-4">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-accent">
                    {layer.stage}
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-ink">{layer.detail}</div>
                </div>
                <div className="border-t border-rule pt-2 font-mono text-[11px] text-subtle">
                  {layer.stack}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Trust & limits */}
      <section id="trust-limits" className="border-b border-rule bg-surface">
        <div className="nc-rail nc-crosshair-row grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-rule">
          <span className="nc-crosshair-tl" aria-hidden="true" />
          <span className="nc-crosshair-tr" aria-hidden="true" />

          <div className="p-6 sm:p-8">
            <p className="nc-eyebrow text-accent mb-2">07 · Methodology checklist</p>
            <h2 className="font-sans text-2xl sm:text-3xl font-medium leading-[1.05] tracking-[-0.05em] text-ink m-0 mb-4">
              Built against leakage and post-hoc tuning.
            </h2>
            <ul className="space-y-2.5 p-0 m-0 list-none">
              {methodologyChecks.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-muted">
                  <CheckIcon className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-6 sm:p-8 bg-elevated">
            <p className="nc-eyebrow text-warn mb-2">Scope & limitations</p>
            <h2 className="font-sans text-2xl sm:text-3xl font-medium leading-[1.05] tracking-[-0.05em] text-ink m-0 mb-4">
              What this benchmark does not claim.
            </h2>
            <ul className="space-y-2.5 p-0 m-0 list-none">
              {limitations.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-muted">
                  <span aria-hidden="true" className="font-mono text-warn shrink-0">
                    —
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Closing CTA band mirroring hero dithered gradient */}
      <section className="nc-dither-band border-b border-rule">
        <div className="nc-rail nc-crosshair-row px-4 py-14 sm:px-8 sm:py-16">
          <span className="nc-crosshair-tl" aria-hidden="true" />
          <span className="nc-crosshair-tr" aria-hidden="true" />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-xl">
              <p className="nc-eyebrow text-[#5eead4] mb-2">Explore the workspace</p>
              <h2 className="font-sans text-3xl sm:text-4xl font-medium leading-[1.02] tracking-[-0.055em] text-[#f4f9fa] m-0">
                Inspect every split, trace, and circuit measurement.
              </h2>
            </div>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/overview" variant="heroLight" size="lg" ticks>
                <span>Open dashboard</span>
                <ArrowRightIcon className="h-4 w-4" />
              </ButtonLink>
              <ButtonLink href="/scoring" variant="heroDark" size="lg" ticks>
                <span>Score a transaction</span>
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-surface text-muted">
        <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 font-sans text-sm font-black tracking-[-0.05em] text-ink">
              <NeedlecastMark className="h-4 w-4 text-accent" />
              Needlecast
            </span>
            <span className="font-mono text-subtle">v{process.env.NEXT_PUBLIC_APP_VERSION}</span>
            <span>·</span>
            <span>MIT License</span>
            <span>·</span>
            <span>Needlecast is a research prototype, not a payment-decision system.</span>
          </div>

          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-4 font-mono">
            <Link href="/overview" className="text-muted hover:text-accent no-underline">
              Dashboard
            </Link>
            <Link href="/roadmap" className="text-muted hover:text-accent no-underline">
              Roadmap
            </Link>
            <a
              href="https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-muted hover:text-accent no-underline"
            >
              <span>ULB dataset & terms</span>
              <ArrowUpRightIcon className="h-3 w-3" />
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}
