"use client";

import { useEffect, useState } from "react";
import { AnalystChat } from "@/components/assistant/chat";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { requestSummary, type BatchSummary, type ChatItem, type ScoredItem, type Verdict } from "@/lib/api";
import { actionLabels, rulesReasons, useAssistant, useVerdict, useVerdicts, verdictFor, type SavedVerdicts } from "@/lib/assistant";
import { count } from "@/lib/format";

const tones: Record<Verdict["action"], BadgeTone> = { likely_fraud: "danger", needs_checks: "warn", likely_legitimate: "ok" };

export function ActionBadge({ verdict }: { verdict: Verdict }) {
  return <Badge tone={tones[verdict.action]}>{actionLabels[verdict.action]}</Badge>;
}

export function SourceNote({ value }: { value: Pick<Verdict, "source" | "model" | "rules_reason"> }) {
  return (
    <p className="muted m-0 text-xs">
      {value.source === "ai"
        ? `Written by AI (${value.model}) from the model scores.`
        : value.rules_reason && rulesReasons[value.rules_reason]}
    </p>
  );
}

export function VerdictBody({ verdict }: { verdict: Verdict }) {
  return (
    <div className="grid gap-3 text-sm">
      <p className="m-0">{verdict.summary}</p>
      <div>
        <strong className="text-xs">Evidence from the models</strong>
        <ul className="mt-1 mb-0 list-disc space-y-1 pl-5 text-muted">
          {verdict.evidence.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </div>
      <p className="m-0"><strong className="text-xs">Next step:</strong> {verdict.next_step}</p>
      <details>
        <summary className="cursor-pointer text-xs text-muted">What this verdict can&apos;t know</summary>
        <p className="muted mt-1 mb-0 text-xs">{verdict.missing}</p>
      </details>
      <SourceNote value={verdict} />
    </div>
  );
}

function Problem({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
      <span>Verdicts are unavailable. {message}</span>
      <Button size="sm" variant="secondary" onClick={retry}>Try again</Button>
    </div>
  );
}

/** The suggested verdict and chat for one transaction. */
export function TransactionVerdict({ item, saved, context }: { item: ChatItem; saved?: Verdict; context?: ChatItem[] }) {
  const { data: status } = useAssistant();
  // Replace a rule-based verdict once a language model is connected.
  const upgrade = saved?.source === "rules" && Boolean(status?.model);
  const { error, retry } = useVerdicts(saved && !upgrade ? [] : [scored(item)], true);
  const verdict = verdictFor(item) ?? saved;
  return (
    <>
      <Card aria-live="polite">
        <CardHeader>
          <div>
            <CardTitle>Suggested verdict</CardTitle>
            <CardDescription className="mt-1">This explains the model&apos;s decision. The analyst makes the final one.</CardDescription>
          </div>
          {verdict && <ActionBadge verdict={verdict} />}
        </CardHeader>
        {verdict ? <VerdictBody verdict={verdict} />
          : error ? <Problem message={error} retry={retry} />
          : <p role="status" className="muted m-0 text-sm">Writing the verdict…</p>}
      </Card>
      <AnalystChat key={item.ref} items={context ?? [item]} focus={item.ref} />
    </>
  );
}

/** The verdict for a transaction opened from a batch. The batch table requests it. */
export function InspectedVerdict({ item }: { item: ScoredItem }) {
  const verdict = useVerdict(item);
  return (
    <section aria-label={`Verdict for ${item.ref}`} aria-live="polite" className="mb-5 border border-rule bg-elevated p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Verdict for {item.ref}</CardTitle>
        {verdict && <ActionBadge verdict={verdict} />}
      </div>
      {verdict ? <VerdictBody verdict={verdict} />
        : <p className="muted m-0 text-sm">The verdict appears here as soon as it is written.</p>}
    </section>
  );
}

/** Verdicts accept scores only, so leave the raw inputs out of the request. */
export function scored({ ref, amount, result, status, notes }: ChatItem): ScoredItem {
  return { ref, amount, result, status, notes };
}

/** A summary of the whole batch, a verdict for every transaction, and chat about all of them. */
export function BatchVerdicts({ items, complete, saved }: { items: ChatItem[]; complete: boolean; saved?: SavedVerdicts }) {
  const plain = items.map(scored);
  const { done, waiting, error, retry } = useVerdicts(plain, complete, saved);
  const [summary, setSummary] = useState<{ key: string; value?: BatchSummary; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<string>();
  const [show, setShow] = useState<Verdict["action"] | "all">("all");
  const key = complete && items.length ? `${items.length}:${items[0].result.request_id}:${items.at(-1)?.result.request_id}` : "";

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    requestSummary(plain)
      .then((value) => { if (!cancelled) setSummary({ key, value }); })
      .catch((failure) => {
        if (cancelled) return;
        const whole = saved?.summary.scored === plain.length && plain.every((item) => saved.verdicts[item.result.request_id]);
        if (whole) setSummary({ key, value: saved.summary });
        else setSummary({ key, error: failure instanceof Error ? failure.message : "Try again." });
      });
    return () => { cancelled = true; };
    // The key identifies the finished batch, whose items are rebuilt on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  if (!items.length) return null;
  const current = summary?.key === key ? summary : undefined;
  const rows = items.flatMap((item) => {
    const verdict = verdictFor(item);
    return verdict && (show === "all" || verdict.action === show) ? [{ item, verdict }] : [];
  });

  return (
    <>
      {key && (
        <Card aria-live="polite">
          <CardHeader>
            <div>
              <CardTitle>Batch summary</CardTitle>
              <CardDescription className="mt-1">What happened in these {count.format(items.length)} transactions and where to start.</CardDescription>
            </div>
          </CardHeader>
          {current?.value ? <SummaryBody summary={current.value} />
            : current?.error ? <Problem message={current.error} retry={() => { setSummary(undefined); setAttempt((n) => n + 1); }} />
            : <p role="status" className="muted m-0 text-sm">Summarizing the batch…</p>}
        </Card>
      )}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Verdict for every transaction</CardTitle>
            <CardDescription className="mt-1" role="status">
              {count.format(done)} of {count.format(items.length)} explained{waiting ? "…" : "."}
            </CardDescription>
          </div>
          <label>
            Show
            <select value={show} onChange={(event) => setShow(event.target.value as Verdict["action"] | "all")}>
              <option value="all">All verdicts</option>
              {Object.entries(actionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </CardHeader>
        {error && <Problem message={error} retry={retry} />}
        {rows.length > 0 ? (
          <div className="max-h-[36rem] overflow-y-auto">
            <TableScroll label="Verdicts">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Transaction</TableHead><TableHead>Models</TableHead><TableHead>Verdict and reason</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map(({ item, verdict }) => (
                    <TableRow key={item.result.request_id}>
                      <TableCell className="whitespace-nowrap align-top font-mono text-xs">{item.ref}</TableCell>
                      <TableCell className="align-top">
                        <Badge tone={item.result.decision === "review" ? "danger" : "ok"}>{item.result.decision === "review" ? "Flagged" : "Cleared"}</Badge>
                      </TableCell>
                      <TableCell className="min-w-72 align-top whitespace-normal">
                        <ActionBadge verdict={verdict} />
                        {open === item.ref ? <div className="mt-2"><VerdictBody verdict={verdict} /></div> : <p className="mt-2 mb-0 text-sm">{verdict.summary}</p>}
                        <button
                          type="button"
                          className="mt-2 text-xs text-accent underline underline-offset-4"
                          aria-expanded={open === item.ref}
                          aria-label={`${open === item.ref ? "Hide" : "Show"} evidence for ${item.ref}`}
                          onClick={() => setOpen(open === item.ref ? undefined : item.ref)}
                        >
                          {open === item.ref ? "Hide evidence" : "Show evidence"}
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableScroll>
          </div>
        ) : !error && <p className="muted m-0 text-sm">{done ? "No transactions have this verdict." : "Writing the first verdicts…"}</p>}
      </Card>
      {complete && <AnalystChat key={key} items={items.slice(0, 100)} />}
    </>
  );
}

function SummaryBody({ summary }: { summary: BatchSummary }) {
  const facts = [
    ["Review first", summary.review_first.join(", ") || "Nothing was flagged"],
    ["Common reasons for flags", summary.drivers.map((entry) => `${entry.feature} (${entry.cases})`).join(", ") || "None"],
    ["Cleared, but close to the threshold", summary.near_threshold_total
      ? `${summary.near_threshold.join(", ")}${summary.near_threshold_total > summary.near_threshold.length ? ` and ${summary.near_threshold_total - summary.near_threshold.length} more` : ""}`
      : "None"],
    ["Decisions changed by the QSVM", `${summary.quantum_changed} of ${summary.quantum_rescored} second opinions`],
  ];
  return (
    <div className="grid gap-4 text-sm">
      <p className="m-0">{summary.overview}</p>
      <dl className="m-0 grid grid-cols-1 gap-px border border-rule bg-rule sm:grid-cols-2">
        {facts.map(([name, value]) => (
          <div key={name} className="bg-surface p-3">
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="m-0 mt-1 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <SourceNote value={summary} />
    </div>
  );
}
