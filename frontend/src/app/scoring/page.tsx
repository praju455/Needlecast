"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";

import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { BatchReview } from "@/components/scoring/batch";
import { demoCases, demoPolicyId } from "@/components/scoring/demo-cases";
import { ScoreTrace } from "@/components/scoring/trace";
import { Card } from "@/components/ui/card";
import { readActiveRun, score, type ScoreResponse } from "@/lib/api";

export default function ScoringPage() {
  const { mode } = useEvidenceSource();
  return <ScoringForm key={mode} mode={mode} />;
}

function ScoringForm({ mode }: { mode: "stub" | "live" }) {
  const live = mode === "live";
  const active = useSWR(live ? "active-score-run" : null, readActiveRun, { shouldRetryOnError: false });
  const [amount, setAmount] = useState("");
  const [transaction, setTransaction] = useState("");
  const [result, setResult] = useState<ScoreResponse>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState(false);
  const showDemoCases = active.data?.policy_id === demoPolicyId;

  async function runScore(input: string) {
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      if (live) {
        if (!active.data) throw new Error("No active model is available for scoring.");
        let values: unknown;
        try { values = JSON.parse(input); } catch { throw new Error("Enter a valid JSON object."); }
        if (!values || typeof values !== "object" || Array.isArray(values)) {
          throw new Error("Enter a JSON object with the required features.");
        }
        const record = values as Record<string, number>;
        const fields = active.data.feature_names;
        if (Object.keys(record).length !== fields.length || fields.some(name => !Number.isFinite(record[name])) || record.Amount < 0) {
          throw new Error("Provide finite numeric values for all required features and a nonnegative Amount.");
        }
        const response = await score({ feature_schema_id: active.data.feature_schema_id, transaction: record, explain: true, mode });
        setResult(response);
        if (response.bundle_id !== active.data.run_id) void active.mutate();
      } else {
        setResult(await score({ feature_schema_id: "sample-v1", transaction: { amount: Number(input) }, mode: "stub" }));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Scoring is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runScore(live ? transaction : amount);
  }

  return (
    <>
      <PageIntro title="Transaction scoring" description={live ? "Score a transaction with the active published model." : "Use a synthetic amount to observe the two-stage routing policy."} />
      {active.data && <div className="section-card">
        <p className="run-meta">Active run <strong>{active.data.run_id}</strong>
          {active.data.quantum_routing_enabled ? "QSVM routing enabled" : "XGBoost only"}
        </p>
        <div className="actions" role="group" aria-label="Scoring view">
          <button className={batch ? "secondary" : "primary"} type="button" aria-pressed={!batch} onClick={() => setBatch(false)}>Single transaction</button>
          <button className={batch ? "primary" : "secondary"} type="button" aria-pressed={batch} onClick={() => setBatch(true)}>Batch review</button>
        </div>
      </div>}
      {active.data && <div hidden={!batch}><BatchReview run={active.data} /></div>}
      <div hidden={batch}>
      {live && (active.error || !active.data) ? <ResourceState error={active.error} loading={active.isLoading} empty
        emptyMessage="No active model is available for scoring." retry={() => void active.mutate()} /> : <Card>
        {showDemoCases && <fieldset className="section-card run-guidance">
          <legend>Synthetic demo cases</legend>
          <p className="muted">Try a case that bypasses QSVM and a borderline case that receives a second score.</p>
          <div className="actions">
            {demoCases.map(example => <button className="secondary" key={example.label} type="button" disabled={busy}
              onClick={() => {
                const values = Object.fromEntries(example.features.map((value, index) => [`V${index + 1}`, value]));
                const input = JSON.stringify({ ...values, Amount: 42.5 }, null, 2);
                setTransaction(input);
                void runScore(input);
              }}>{example.label}</button>)}
          </div>
        </fieldset>}
        <form onSubmit={submit}>
          {live ? <label>Transaction features as JSON
            <textarea required value={transaction} rows={10} spellCheck={false} aria-describedby="feature-instructions"
              onChange={event => setTransaction(event.target.value)} />
          </label> : <label>Sample amount in INR
            <input required min="0" step="0.01" type="number" value={amount}
              onChange={event => setAmount(event.target.value)} />
          </label>}
          {live && <p id="feature-instructions" className="muted">Use ULB features V1 through V28 and Amount. The synthetic example fills the required fields.</p>}
          <div className="actions">
            <button className="primary" type="submit" disabled={busy}>Score transaction</button>
            {live && !showDemoCases && <button className="secondary" type="button" disabled={busy} onClick={() => setTransaction(JSON.stringify(
              Object.fromEntries((active.data?.feature_names ?? []).map(name => [name, name === "Amount" ? 42.5 : 0])), null, 2,
            ))}>Use synthetic example</button>}
            {!live && <button className="secondary" type="button" onClick={() => setAmount("5")}>Pick a sample</button>}
          </div>
        </form>
      </Card>}
      <Card aria-live="polite">
        {busy ? <p role="status">Scoring transaction…</p> : error ? <p role="alert">{error}</p>
          : result ? <ScoreTrace result={result} /> : <p>Submit a transaction to see its scoring trace.</p>}
      </Card>
      </div>
    </>
  );
}
