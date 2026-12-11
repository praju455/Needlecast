import { ArrowUpRightIcon } from "@/components/ui/icons";

const GRID_DOTS = 1000;
// ~0.172% of 1000 cells -> 2 cells represent rare fraud transactions visually
const FRAUD_INDICES = new Set([214, 742]);

export function ProblemSection() {
  return (
    <section id="problem" className="border-b border-rule bg-surface">
      <div className="nc-rail nc-crosshair-row px-4 py-14 sm:px-8 sm:py-16">
        <span className="nc-crosshair-tl" aria-hidden="true" />
        <span className="nc-crosshair-tr" aria-hidden="true" />

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center">
          <div>
            <p className="nc-eyebrow text-accent mb-3">01 · The class-imbalance problem</p>
            <h2 className="font-sans text-3xl sm:text-4xl font-medium leading-[1.02] tracking-[-0.055em] text-ink m-0">
              99.83% accuracy can still catch zero frauds.
            </h2>
            <p className="mt-4 text-sm sm:text-[15px] leading-relaxed text-muted">
              In the published{" "}
              <a
                href="https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-accent underline underline-offset-4 hover:text-accent-hover"
              >
                <span>ULB Credit Card Fraud benchmark</span>
                <ArrowUpRightIcon className="h-3.5 w-3.5" />
              </a>
              , fraudulent charges make up roughly <strong className="text-ink">0.172%</strong> of
              records. A trivial rule that clears every transaction reaches about{" "}
              <strong className="text-ink">99.83%</strong> accuracy while catching nothing.
              Needlecast therefore evaluates fraud recall, alert volume, average precision, and
              expected review cost across chronological windows.
            </p>

            <dl className="mt-6 grid grid-cols-3 gap-px border border-rule bg-rule">
              <div className="bg-elevated p-3.5">
                <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                  Transactions
                </dt>
                <dd className="mt-1 m-0 font-sans text-2xl sm:text-[26px] font-bold tracking-[-0.04em] text-ink tabular-nums">
                  284,807
                </dd>
              </div>
              <div className="bg-elevated p-3.5">
                <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                  Fraud cases
                </dt>
                <dd className="mt-1 m-0 font-sans text-2xl sm:text-[26px] font-bold tracking-[-0.04em] text-accent tabular-nums">
                  492
                </dd>
              </div>
              <div className="bg-elevated p-3.5">
                <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                  Prevalence
                </dt>
                <dd className="mt-1 m-0 font-sans text-2xl sm:text-[26px] font-bold tracking-[-0.04em] text-ink tabular-nums">
                  0.172%
                </dd>
              </div>
            </dl>
          </div>

          <div className="border border-rule bg-canvas p-4 sm:p-5 rounded-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted">
              <span>1,000-cell stream density (~0.172% fraud)</span>
              <span className="inline-flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[1px] bg-rule-strong" />
                  Legitimate
                </span>
                <span className="inline-flex items-center gap-1.5 text-accent">
                  <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[1px] bg-accent" />
                  Fraud
                </span>
              </span>
            </div>
            <div
              role="img"
              aria-label="Dot matrix of 1,000 transactions showing 2 highlighted fraud cases representing roughly 0.172 percent prevalence"
              className="grid gap-[3px]"
              style={{ gridTemplateColumns: "repeat(40, minmax(0, 1fr))" }}
            >
              {Array.from({ length: GRID_DOTS }, (_, index) => {
                const isFraud = FRAUD_INDICES.has(index);
                return (
                  <span
                    key={index}
                    className={
                      isFraud
                        ? "aspect-square rounded-[1px] bg-accent shadow-[0_0_8px_var(--nc-accent)]"
                        : "aspect-square rounded-[1px] bg-rule"
                    }
                  />
                );
              })}
            </div>
            <p className="mt-3 mb-0 font-mono text-[11px] text-subtle">
              Source: ULB Credit Card Fraud dataset (492 / 284,807 transactions).
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
