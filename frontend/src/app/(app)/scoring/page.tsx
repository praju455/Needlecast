"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";

import { TransactionVerdict } from "@/components/assistant/verdict";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { BatchReview } from "@/components/scoring/batch";
import { demoCases, demoPolicyId, demoTransaction } from "@/components/scoring/demo-cases";
import { WhatIf } from "@/components/scoring/what-if";
import { ScoreTrace } from "@/components/scoring/trace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { recordScore, timedScore } from "@/lib/activity";
import { readActiveRun, type ScoreResponse } from "@/lib/api";

export default function ScoringPage() {
  const { mode } = useEvidenceSource();
  return <ScoringForm key={mode} mode={mode} />;
}

type ViewKey = "single" | "batch" | "what-if";

function ScoringForm({ mode }: { mode: "stub" | "live" }) {
  const live = mode === "live";
  const active = useSWR(live ? "active-score-run" : null, readActiveRun, {
    shouldRetryOnError: false,
  });
  const [transaction, setTransaction] = useState("");
  const [result, setResult] = useState<ScoreResponse>();
  const [scoredInput, setScoredInput] = useState<Record<string, number>>();
  const [error, setError] = useState("");
  const [caseError, setCaseError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<ViewKey>(live ? "single" : "batch");
  const showDemoCases = active.data?.quantum_routing_enabled && active.data.policy_id === demoPolicyId;

  async function runScore(input: string) {
    setBusy(true);
    setError("");
    setCaseError("");
    setResult(undefined);
    try {
      if (live) {
        if (!active.data) throw new Error("No active model is available for scoring.");
        let values: unknown;
        try {
          values = JSON.parse(input);
        } catch {
          throw new Error("Enter a valid JSON object.");
        }
        if (!values || typeof values !== "object" || Array.isArray(values)) {
          throw new Error("Enter a JSON object with the required features.");
        }
        const record = values as Record<string, number>;
        const fields = active.data.feature_names;
        if (
          Object.keys(record).length !== fields.length ||
          fields.some((name) => !Number.isFinite(record[name])) ||
          record.Amount < 0
        ) {
          throw new Error(
            "Provide finite numeric values for all required features and a nonnegative Amount.",
          );
        }
        const { result: response, responseMs } = await timedScore({
          feature_schema_id: active.data.feature_schema_id,
          transaction: record,
          explain: true,
          mode,
        });
        setScoredInput(record);
        setResult(response);
        setCaseError(recordScore({ transaction: record, result: response, origin: "Single transaction", responseMs }));
        if (response.bundle_id !== active.data.run_id || response.policy_id !== active.data.policy_id) {
          void active.mutate();
        }
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Scoring is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runScore(transaction);
  }

  const tabs: { key: ViewKey; label: string; shown: boolean }[] = [
    { key: "single", label: "Single transaction", shown: true },
    { key: "batch", label: "Batch review", shown: true },
    { key: "what-if", label: "What-if", shown: Boolean(active.data) },
  ];

  return (
    <>
      <PageIntro
        eyebrow={live ? "Live scoring" : "Sample scoring"}
        title="Transaction scoring"
        description="Score one transaction against the published cascade, or upload a ULB or IEEE-CIS CSV and review the whole batch: totals, a written summary, a verdict for every row, and the gaps worth filling."
      />

      <Card className="bg-elevated py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="run-meta m-0 font-mono text-xs">
            {active.data ? (
              <>
                <span>
                  Active run <strong className="text-ink">{active.data.run_id}</strong>
                </span>
                <span className="text-rule-strong">·</span>
                <span>
                  Seed <strong className="text-ink">{active.data.seed}</strong>
                </span>
                <Badge tone={active.data.quantum_routing_enabled ? "live" : "info"}>
                  {active.data.quantum_routing_enabled ? "QSVM routing enabled" : "XGBoost only"}
                </Badge>
              </>
            ) : (
              <span>Upload scoring needs no published run.</span>
            )}
          </p>
          <div className="actions m-0" role="group" aria-label="Scoring view">
            {tabs
              .filter((tab) => tab.shown)
              .map(({ key, label }) => (
                <Button
                  key={key}
                  variant={view === key ? "primary" : "secondary"}
                  size="sm"
                  aria-pressed={view === key}
                  onClick={() => setView(key)}
                >
                  {label}
                </Button>
              ))}
          </div>
        </div>
      </Card>

      <div hidden={view !== "batch"}>
        <BatchReview run={active.data} />
      </div>

      {active.data && (
        <div hidden={view !== "what-if"}>
          <WhatIf key={active.data.policy_id} run={active.data} current={transaction} />
        </div>
      )}

      <div hidden={view !== "single"}>
        {!live ? (
          <Card>
            <p className="m-0 text-sm text-muted">
              Single-transaction scoring runs against a published run. Switch the data source to
              live, or open <strong className="text-ink">Batch review</strong> to score a CSV with
              the dataset&apos;s own model.
            </p>
          </Card>
        ) : active.error || !active.data ? (
          <ResourceState
            error={active.error}
            loading={active.isLoading}
            empty
            emptyMessage="No active model is available for scoring."
            retry={() => void active.mutate()}
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <Card>
                {showDemoCases && (
                  <fieldset className="section-card run-guidance bg-elevated mt-0">
                    <legend className="nc-eyebrow text-accent px-1">Generated demo cases</legend>
                    <p className="muted text-xs mt-1 mb-3">
                      Compare a clear classical exit against a borderline vector that enters the
                      QSVM uncertainty band.
                    </p>
                    <div className="actions m-0">
                      {demoCases.map((example, index) => (
                        <Button
                          variant={index === 1 ? "primary" : "secondary"}
                          size="sm"
                          key={example.label}
                          disabled={busy}
                          onClick={() => {
                            const input = JSON.stringify(demoTransaction(example.features), null, 2);
                            setTransaction(input);
                            void runScore(input);
                          }}
                        >
                          {example.label}
                        </Button>
                      ))}
                    </div>
                  </fieldset>
                )}

                {!showDemoCases && (
                  <p className="muted text-xs">
                    {active.data?.quantum_routing_enabled
                      ? "The built-in borderline case is available with the seed 42 hybrid policy."
                      : "The active policy uses XGBoost for every transaction. The borderline case is available when the seed 42 hybrid policy is active."}
                  </p>
                )}

                <form onSubmit={submit} className="space-y-4">
                  <label>
                    Transaction features as JSON
                    <textarea
                      required
                      value={transaction}
                      rows={11}
                      spellCheck={false}
                      aria-describedby="feature-instructions"
                      onChange={(event) => setTransaction(event.target.value)}
                    />
                  </label>

                  <p id="feature-instructions" className="muted text-xs m-0">
                    Use ULB features V1 through V28 and Amount. The synthetic example fills the
                    required fields.
                  </p>

                  <div className="actions">
                    <Button variant="primary" type="submit" disabled={busy}>
                      Score transaction
                    </Button>
                    {!showDemoCases && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          setTransaction(
                            JSON.stringify(
                              Object.fromEntries(
                                (active.data?.feature_names ?? []).map((name) => [
                                  name,
                                  name === "Amount" ? 42.5 : 0,
                                ]),
                              ),
                              null,
                              2,
                            ),
                          )
                        }
                      >
                        Use synthetic example
                      </Button>
                    )}
                  </div>
                </form>
              </Card>

              <Card className="bg-elevated space-y-2">
                <span className="nc-eyebrow text-muted">Route guide</span>
                <ul className="m-0 list-none p-0 space-y-2 text-xs text-muted">
                  <li>
                    <strong className="font-mono text-ink">classical_only</strong> — outside the
                    band; XGBoost threshold settles immediately.
                  </li>
                  <li>
                    <strong className="font-mono text-ink">quantum_rescored</strong> — inside the
                    band; 8-qubit QSVM simulator issues second score.
                  </li>
                  <li>
                    <strong className="font-mono text-ink">classical_fallback</strong> — quantum
                    budget timed out or unavailable; classical decision stands.
                  </li>
                </ul>
              </Card>
            </div>

            <div className="space-y-5 lg:col-span-7">
              <Card aria-live="polite">
                {busy ? (
                  <p role="status" className="font-mono text-xs text-muted m-0">
                    Scoring transaction…
                  </p>
                ) : error ? (
                  <p role="alert" className="text-sm font-medium text-danger m-0">
                    {error}
                  </p>
                ) : result ? (
                  <>
                    {caseError && (
                      <p role="alert" className="mt-0 text-sm font-medium text-danger">
                        This result was not added to the case queue. {caseError}
                      </p>
                    )}
                    <ScoreTrace result={result} />
                  </>
                ) : (
                  <div className="py-8 space-y-3">
                    <span className="nc-eyebrow text-muted">Awaiting request</span>
                    <p className="text-sm text-muted m-0 max-w-md">
                      Submit a transaction on the left to inspect its payment trace card, threshold
                      axis, stage latency breakdown, TreeSHAP feature drivers, and QSVM support
                      matches.
                    </p>
                  </div>
                )}
              </Card>
              {result && scoredInput && (
                <TransactionVerdict
                  key={result.request_id}
                  item={{ ref: "This transaction", amount: scoredInput.Amount, transaction: scoredInput, result }}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
