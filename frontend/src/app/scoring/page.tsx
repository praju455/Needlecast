"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";

import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      if (live) {
        if (!active.data) throw new Error("No active model is available for scoring.");
        let values: unknown;
        try { values = JSON.parse(transaction); } catch { throw new Error("Enter a valid JSON object."); }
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
        setResult(await score({ feature_schema_id: "sample-v1", transaction: { amount: Number(amount) }, mode: "stub" }));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Scoring is unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageIntro title="Transaction scoring" description={live ? "Score a transaction with the active published model." : "Use a synthetic amount to observe the two-stage routing policy."} />
      {live && (active.error || !active.data) ? <ResourceState error={active.error} loading={active.isLoading} empty
        emptyMessage="No active model is available for scoring." retry={() => void active.mutate()} /> : <Card>
        {live && active.data && <p className="run-guidance">Active run <strong>{active.data.run_id}</strong> · {active.data.feature_schema_id}</p>}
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
            {live ? <button className="secondary" type="button" disabled={busy} onClick={() => setTransaction(JSON.stringify(
              Object.fromEntries((active.data?.feature_names ?? []).map(name => [name, name === "Amount" ? 42.5 : 0])), null, 2,
            ))}>Use synthetic example</button> : <button className="secondary" type="button" onClick={() => setAmount("5")}>Pick a sample</button>}
          </div>
        </form>
      </Card>}
      <Card aria-live="polite">
        {busy ? <p role="status">Scoring transaction…</p> : error ? <p role="alert">{error}</p>
          : result ? <ScoreTrace result={result} /> : <p>Submit a transaction to see its scoring trace.</p>}
      </Card>
    </>
  );
}
