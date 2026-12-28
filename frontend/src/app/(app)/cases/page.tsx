"use client";

import Link from "next/link";
import { useState } from "react";
import { mutate } from "swr";
import { SavedNotes } from "@/components/assistant/notes";
import { TransactionVerdict } from "@/components/assistant/verdict";
import { PageIntro } from "@/components/common/page-intro";
import { KpiStrip } from "@/components/dashboard/primitives";
import { ScoreTrace } from "@/components/scoring/trace";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { saveNote, type ChatItem } from "@/lib/api";
import { analystId, actionLabels, useAssistant } from "@/lib/assistant";
import { actionForStatus, recordReview } from "@/lib/audit";
import { downloadReport, routeLabels } from "@/lib/case-report";
import { byRisk, caseStatuses, clearCases, decideCase, useCases, type CaseStatus, type FraudCase } from "@/lib/cases";
import { count, percent } from "@/lib/format";

const tones: Record<CaseStatus, BadgeTone> = { open: "info", verify: "warn", confirmed: "danger", genuine: "ok" };
const decisions = ["confirmed", "genuine", "verify"] as const;
const toItem = (item: FraudCase): ChatItem => ({
  ref: item.id, amount: item.amount, result: item.result, status: item.status, notes: item.notes,
});
const message = (failure: unknown) => (failure instanceof Error ? failure.message : "The change was not saved.");

export default function CasesPage() {
  const cases = useCases();
  const [filter, setFilter] = useState<CaseStatus | "all">("all");
  const [selectedId, setSelectedId] = useState<string>();
  const [error, setError] = useState("");
  const total = (status: CaseStatus) => cases.filter((item) => item.status === status).length;
  const visible = cases.filter((item) => filter === "all" || item.status === filter).sort(byRisk);
  const selected = cases.find((item) => item.id === selectedId);
  const resolved = total("confirmed") + total("genuine");

  function clear(resolvedOnly: boolean) {
    const amount = resolvedOnly ? resolved : cases.length;
    if (!window.confirm(`Delete ${amount} ${resolvedOnly ? "resolved " : ""}case${amount === 1 ? "" : "s"} and their notes from this browser?`)) return;
    try {
      clearCases(resolvedOnly);
      setError("");
    } catch (failure) {
      setError(message(failure));
    }
  }

  return (
    <>
      <PageIntro
        eyebrow="08 · Analyst desk"
        title="Fraud case queue"
        description="Flagged transactions open a case here, highest risk first. Inspect the evidence, record a decision, and download the report."
      />
      <KpiStrip
        items={[
          { label: "Open", value: count.format(total("open")), accent: true, hint: "Waiting for an analyst" },
          { label: caseStatuses.verify, value: count.format(total("verify")), hint: "Cardholder check pending" },
          { label: caseStatuses.confirmed, value: count.format(total("confirmed")), hint: "Decided by an analyst" },
          { label: caseStatuses.genuine, value: count.format(total("genuine")), hint: "False alerts" },
        ]}
      />
      {error && <p role="alert" className="text-sm font-medium text-danger m-0">{error}</p>}

      {cases.length === 0 ? (
        <Card>
          <CardTitle className="mb-2">No cases yet</CardTitle>
          <p className="text-sm text-muted mt-0">Run the live stream or score a CSV. Every flagged transaction opens a case.</p>
          <div className="actions">
            <ButtonLink href="/stream" size="sm">Open live stream</ButtonLink>
            <ButtonLink href="/scoring" size="sm" variant="secondary">Score transactions</ButtonLink>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          <Card className="xl:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Queue</CardTitle>
                <CardDescription className="mt-1">{count.format(visible.length)} of {count.format(cases.length)} cases</CardDescription>
              </div>
              <label>
                Status
                <select value={filter} onChange={(event) => setFilter(event.target.value as CaseStatus | "all")}>
                  <option value="all">All cases</option>
                  {Object.entries(caseStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </CardHeader>
            {visible.length === 0 ? (
              <p className="text-sm text-muted">No cases have this status.</p>
            ) : (
              <TableScroll label="Fraud case queue">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Case</TableHead><TableHead>Risk</TableHead><TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((item) => (
                      <TableRow key={item.id} className={item.id === selectedId ? "bg-wash" : undefined}>
                        <TableCell>
                          <button
                            type="button"
                            aria-label={`Open case ${item.id}`}
                            aria-pressed={item.id === selectedId}
                            onClick={() => setSelectedId(item.id)}
                            className="block whitespace-nowrap font-mono text-xs font-medium text-accent underline underline-offset-4"
                          >
                            {item.id}
                          </button>
                          <span className="mt-1 block text-xs text-muted">{item.origin}</span>
                          <span className="block text-xs text-muted">Amount {item.amount.toFixed(2)}</span>
                          {item.verdict && <span className="block text-xs text-muted">Suggested: {actionLabels[item.verdict.action].toLowerCase()}</span>}
                        </TableCell>
                        <TableCell className="font-mono">{percent.format(item.result.final_score)}</TableCell>
                        <TableCell><Badge tone={tones[item.status]}>{caseStatuses[item.status]}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableScroll>
            )}
            <div className="actions mt-4">
              <Button size="sm" variant="secondary" disabled={!resolved} onClick={() => clear(true)}>Clear resolved</Button>
              <Button size="sm" variant="ghost" onClick={() => clear(false)}>Clear all</Button>
            </div>
            <p className="muted text-xs mt-3 mb-0">
              Cases are saved in this browser without V1–V28 values. Verdicts and chat send scores and notes to the server and its language model. Scoring the same input again reuses its case.
            </p>
          </Card>
          <div className="space-y-5 xl:col-span-7">
            {selected ? (
              <CaseDetail key={selected.id} item={selected} cases={cases} />
            ) : (
              <Card><p className="m-0 text-sm text-muted">Open a case to see why it was flagged and record a decision.</p></Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function CaseDetail({ item, cases }: { item: FraudCase; cases: FraudCase[] }) {
  const { data: assistant } = useAssistant();
  const [remember, setRemember] = useState(false);
  const [remembered, setRemembered] = useState("");
  const [status, setStatus] = useState(item.status);
  const [notes, setNotes] = useState(item.notes);
  const [error, setError] = useState("");
  const [audit, setAudit] = useState("");
  const [busy, setBusy] = useState(false);
  const changed = status !== item.status || notes !== item.notes;
  // The API accepts 100 transactions, so send this case and the most recent others.
  const context = [item, ...cases.filter((other) => other.id !== item.id).slice(-99)].map(toItem);

  async function save() {
    try {
      decideCase(item.id, status, notes);
      setError("");
      setRemembered("");
      setAudit("");
    } catch (failure) {
      setError(message(failure));
      return;
    }
    const action = actionForStatus(status);
    if (action) void recordReview(item, action, notes).then(setAudit);
    const analyst = analystId();
    if (!remember || !notes.trim() || !analyst) return;
    try {
      const drivers = (item.result.evidence?.shap ?? []).filter((entry) => entry.margin_contribution > 0).slice(0, 3).map((entry) => entry.feature);
      await saveNote(analyst, `Case ${item.id} was marked ${caseStatuses[status].toLowerCase()}. ${drivers.length ? `Raised by ${drivers.join(", ")}. ` : ""}Analyst note: ${notes.trim()}`);
      setRemember(false);
      setRemembered("The assistant will remember this note.");
      void mutate((key) => Array.isArray(key) && key[0] === "analyst-notes");
    } catch (failure) {
      setError(`The decision was saved, but the note was not remembered. ${message(failure)}`);
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Case {item.id}</CardTitle>
            <CardDescription className="mt-1">
              {routeLabels[item.result.route]} · {new Date(item.createdAt).toLocaleString("en-IN")}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            {item.recorded && <Badge tone="stub">Recorded replay</Badge>}
            <Badge tone={tones[item.status]}>{caseStatuses[item.status]}</Badge>
          </div>
        </CardHeader>
        <div className="space-y-4">
          <div className="actions m-0" role="group" aria-label="Analyst decision">
            {decisions.map((key) => (
              <Button key={key} size="sm" variant={status === key ? "primary" : "secondary"} aria-pressed={status === key} onClick={() => setStatus(key)}>
                {caseStatuses[key]}
              </Button>
            ))}
          </div>
          <div className="pt-3">
            <label>
              Analyst notes
              <textarea rows={3} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </label>
          </div>
          {assistant?.memory && (
            <label style={{ display: "inline-flex" }} className="flex-row items-center gap-2 text-xs">
              <input type="checkbox" checked={remember} disabled={!notes.trim()} onChange={(event) => setRemember(event.target.checked)} />
              <span>Let the assistant remember this note (saved with Mem0)</span>
            </label>
          )}
          <div className="actions">
            <Button
              size="sm"
              disabled={!changed && !(remember && notes.trim())}
              onClick={() => void save()}
            >
              Save decision
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || changed}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await downloadReport(item);
                } catch {
                  setError("The report could not be created. Try again.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Download PDF report
            </Button>
          </div>
          <p role="status" className="muted text-xs m-0">
            {changed ? "Save the decision to include it in the report." : item.history.length ? `Decision saved. ${remembered}` : "No decision saved yet."}
          </p>
          {error && <p role="alert" className="text-sm font-medium text-danger m-0">{error}</p>}
          {audit && <p role="status" className="muted text-xs m-0">{audit}</p>}
          {item.history.length > 0 && (
            <details>
              <summary className="cursor-pointer text-xs text-muted">Decision history ({item.history.length})</summary>
              <ol className="mt-2 mb-0 space-y-1 pl-5 text-xs text-muted">
                {item.history.map((entry, index) => (
                  <li key={index}>{new Date(entry.at).toLocaleString("en-IN")} · {caseStatuses[entry.status]}{entry.notes && ` · ${entry.notes}`}</li>
                ))}
              </ol>
            </details>
          )}
        </div>
      </Card>
      <TransactionVerdict item={toItem(item)} saved={item.verdict} context={context} />
      <SavedNotes />
      <Card><ScoreTrace result={item.result} /></Card>
      <Link href="/budget" className="text-xs text-accent">See how review capacity affects the frauds you catch →</Link>
    </>
  );
}
