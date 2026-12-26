"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { BatchVerdicts } from "@/components/assistant/verdict";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { KpiStrip } from "@/components/dashboard/primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { recordScore, timedScore } from "@/lib/activity";
import type { ScoreResponse } from "@/lib/api";
import type { SavedVerdicts } from "@/lib/assistant";
import { count, percent } from "@/lib/format";

type Entry = { transaction: Record<string, number>; result: ScoreResponse };
type Row = { number: number; transaction: Record<string, number>; amount: number; result: ScoreResponse };
const speeds = { Slow: 2000, Normal: 1000, Fast: 300 } as const;

async function loadRecording() {
  const recording = await import("@/content/stream-recording.json");
  return recording.default.entries as Entry[];
}

async function loadVerdicts() {
  return (await import("@/content/stream-verdicts.json")).default as SavedVerdicts;
}

export default function StreamPage() {
  const { activeRun } = useEvidenceSource();
  const recording = useSWR("stream-recording", loadRecording, { revalidateOnFocus: false });
  const savedVerdicts = useSWR("stream-verdicts", loadVerdicts, { revalidateOnFocus: false });
  const [choice, setChoice] = useState<"live" | "recorded">();
  const [speed, setSpeed] = useState<keyof typeof speeds>("Normal");
  const [playing, setPlaying] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const source = choice ?? (activeRun ? "live" : "recorded");
  const entries = recording.data;
  const next = rows.length;
  const finished = entries !== undefined && next >= entries.length;
  const running = playing && !finished;
  const schema = activeRun?.feature_schema_id;

  useEffect(() => {
    if (!running || !entries) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { transaction, result: recorded } = entries[next];
      try {
        let result = recorded;
        let responseMs: number | undefined;
        if (source === "live") {
          if (!schema) throw new Error("The scoring API is offline. Switch to the recorded run to continue.");
          ({ result, responseMs } = await timedScore({ feature_schema_id: schema, transaction, mode: "live", explain: true }));
        }
        if (cancelled) return;
        setRows((previous) => [...previous, { number: next + 1, transaction, amount: transaction.Amount, result }]);
        const problem = recordScore({ transaction, result, origin: `Stream transaction ${next + 1}`, recorded: source === "recorded", responseMs });
        if (problem) setError(problem);
      } catch (failure) {
        if (cancelled) return;
        setPlaying(false);
        setError(failure instanceof Error ? failure.message : "The stream stopped.");
      }
    }, speeds[speed]);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [entries, next, running, schema, source, speed]);

  const flagged = rows.filter((row) => row.result.decision === "review").length;
  const rescored = rows.filter((row) => row.result.route === "quantum_rescored").length;
  const latest = rows.at(-1);

  return (
    <>
      <PageIntro
        eyebrow="07 · Analyst desk"
        title="Live transaction stream"
        description="Watch 50 synthetic transactions arrive one at a time. Each one is cleared, sent to the QSVM for a second opinion, or flagged for an analyst."
      />
      {recording.error || !entries ? (
        <ResourceState loading={recording.isLoading} error={recording.error} empty retry={() => void recording.mutate()} />
      ) : (
        <>
          <Card>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="actions m-0">
                <Button disabled={finished} onClick={() => { setError(""); setPlaying(!running); }}>
                  {running ? "Pause" : next ? "Resume" : "Start stream"}
                </Button>
                <Button variant="secondary" disabled={!next} onClick={() => { setPlaying(false); setRows([]); setError(""); }}>Reset</Button>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <label>
                  Scores from
                  <select value={source} disabled={next > 0 && !error} onChange={(event) => { setChoice(event.target.value as "live" | "recorded"); setError(""); }}>
                    <option value="live" disabled={!activeRun}>{activeRun ? `Live model · ${activeRun.run_id}` : "Live model (offline)"}</option>
                    <option value="recorded">Recorded model run</option>
                  </select>
                </label>
                <label>
                  Speed
                  <select value={speed} onChange={(event) => setSpeed(event.target.value as keyof typeof speeds)}>
                    {Object.keys(speeds).map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <div role="progressbar" aria-label="Stream progress" aria-valuemin={0} aria-valuemax={entries.length} aria-valuenow={next} className="mt-4 h-1.5 w-full bg-rule">
              <div className="h-full bg-accent transition-[width]" style={{ width: `${(next / entries.length) * 100}%` }} />
            </div>
            <p className="muted text-xs mt-2 mb-0">
              {source === "recorded"
                ? "Replaying scores saved from the seed-42 hybrid model. No API calls are made."
                : "Each transaction is scored by the active model now."}{" "}
              All transactions are synthetic, so flags are not confirmed fraud.
            </p>
            {error && <p role="alert" className="text-sm font-medium text-danger mt-3 mb-0">{error}</p>}
          </Card>
          <KpiStrip
            items={[
              { label: "Processed", value: `${count.format(next)} / ${entries.length}`, hint: finished ? "Stream complete" : running ? "Streaming" : "Paused" },
              { label: "Cleared", value: count.format(next - flagged), hint: "No analyst action" },
              { label: "QSVM second opinions", value: count.format(rescored), accent: true, hint: "Inside the routing band" },
              { label: "Flagged", value: count.format(flagged), hint: <Link href="/cases" className="text-accent">Open the case queue →</Link> },
            ]}
          />
          {latest && <Journey row={latest} />}
          <BatchVerdicts
            complete={!running}
            saved={savedVerdicts.data}
            items={rows.map(({ number, amount, transaction, result }) => ({
              ref: `Transaction ${number}`, amount, transaction, result,
            }))}
          />
          {next > 0 && (
            <Card>
              <CardTitle className="mb-3">Latest transactions</CardTitle>
              <TableScroll label="Latest streamed transactions">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {["No.", "Amount", "XGBoost", "QSVM", "Final score", "Decision"].map((head) => <TableHead key={head}>{head}</TableHead>)}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.slice(-12).reverse().map(({ number, amount, result }) => (
                      <TableRow key={number}>
                        <TableCell className="font-mono">{number}</TableCell>
                        <TableCell className="font-mono">{amount.toFixed(2)}</TableCell>
                        <TableCell className="font-mono">{percent.format(result.classical.score)}</TableCell>
                        <TableCell className="font-mono">{result.quantum ? percent.format(result.quantum.score) : result.fallback_reason ? "Fallback" : "Skipped"}</TableCell>
                        <TableCell className="font-mono">{percent.format(result.final_score)}</TableCell>
                        <TableCell><Decision result={result} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableScroll>
            </Card>
          )}
        </>
      )}
    </>
  );
}

function Decision({ result }: { result: ScoreResponse }) {
  const review = result.decision === "review";
  return <Badge tone={review ? "danger" : "ok"}>{review ? "Flagged" : "Cleared"}</Badge>;
}

function Journey({ row: { number, amount, result } }: { row: Row }) {
  const changed = result.classical_decision && result.classical_decision !== result.decision;
  const steps = [
    { name: "Arrives", value: `Amount ${amount.toFixed(2)}`, on: true },
    { name: "XGBoost", value: percent.format(result.classical.score), on: true },
    { name: "QSVM", value: result.quantum ? percent.format(result.quantum.score) : result.fallback_reason ? "Fallback to XGBoost" : "Skipped", on: Boolean(result.quantum) },
    { name: "Final score", value: percent.format(result.final_score), on: true },
  ];
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Transaction {number}</CardTitle>
          <CardDescription className="mt-1">
            {changed ? "The QSVM second opinion changed XGBoost's recommendation." : result.quantum ? "The QSVM second opinion kept XGBoost's recommendation." : "XGBoost made this decision."}
          </CardDescription>
        </div>
        <Decision result={result} />
      </CardHeader>
      <ol className="m-0 grid list-none grid-cols-2 gap-px border border-rule bg-rule p-0 sm:grid-cols-4">
        {steps.map((step) => (
          <li key={step.name} className={step.on ? "bg-wash p-3" : "bg-surface p-3 text-muted"}>
            <span className="nc-eyebrow block">{step.name}</span>
            <strong className="mt-1 block font-mono text-sm font-medium">{step.value}</strong>
          </li>
        ))}
      </ol>
    </Card>
  );
}
