"use client";

import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { clerkEnabled, ClerkAccount } from "@/components/auth/clerk";
import { ResourceState } from "@/components/common/resource-state";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import { readEvidence } from "@/lib/api";
import {
  readComplianceStatus, readPredictions, readReviews, recordReview, reviewActions, saveToken, useCredential,
  type ComplianceStatus, type PredictionRecord, type ReviewAction,
} from "@/lib/audit";
import { routeLabels } from "@/lib/case-report";
import { byRisk, caseStatuses, decideCase, useCases, type FraudCase } from "@/lib/cases";
import { count, percent } from "@/lib/format";

const once = { shouldRetryOnError: false };
const when = (value: string) => new Date(value).toLocaleString("en-IN");
const decisionLabel = (value: string) => (value === "review" ? "Flag for review" : "Clear");
const missing = "Not recorded";

export function useStatus() {
  return useSWR("compliance-status", readComplianceStatus, once);
}

export function AuditAccess({ status }: { status?: ComplianceStatus }) {
  const token = useCredential();
  const [draft, setDraft] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    saveToken(draft.trim());
    setDraft("");
  }
  const configured = status && status.database_configured &&
    (status.clerk_configured || status.analyst_access_configured || status.viewer_access_configured);
  return (
    <Card>
      <CardTitle className="mb-2">Server audit trail</CardTitle>
      {!status ? (
        <p className="m-0 text-sm text-muted">The API is needed to use the audit trail.</p>
      ) : !configured ? (
        <p className="m-0 text-sm text-muted">
          Not configured on this server. Set DATABASE_URL and Clerk or an audit token, then run the migrations.
        </p>
      ) : !status.audit_tables_ready ? (
        <p role="alert" className="m-0 text-sm text-danger">The audit tables are missing. Run the database migrations.</p>
      ) : status.clerk_configured ? (
        clerkEnabled ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-sm text-muted">
              {token ? "Signed in. Your account needs the analyst or viewer role." : "Sign in to read or record reviews."}
            </p>
            <ClerkAccount />
          </div>
        ) : (
          <p role="alert" className="m-0 text-sm text-danger">
            The server expects Clerk sign-in, but this dashboard was built without a Clerk publishable key.
          </p>
        )
      ) : token ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-sm text-muted">A token is set for this tab.</p>
          <Button size="sm" variant="ghost" onClick={() => saveToken("")}>Forget token</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <label>
            Audit token
            <input type="password" autoComplete="off" value={draft} onChange={(event) => setDraft(event.target.value)} />
          </label>
          <Button size="sm" type="submit" disabled={!draft.trim()}>Unlock</Button>
          <p className="m-0 w-full text-xs text-muted">An analyst token can record reviews. A viewer token can only read.</p>
        </form>
      )}
    </Card>
  );
}

function Facts({ items }: { items: [string, string][] }) {
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {items.map(([term, value]) => (
        <div key={term} className="min-w-0">
          <dt className="text-xs text-muted">{term}</dt>
          <dd className="m-0 break-all">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ModelTransparency() {
  const status = useStatus();
  const live = status.data?.live_model;
  const evidence = useSWR(live ? ["compliance-evidence", live.run_id] : null, ([, id]) => readEvidence(id), once);
  const token = useCredential();

  if (status.error || !status.data) {
    return <ResourceState loading={!status.error} error={status.error} retry={() => void status.mutate()} />;
  }
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Model in use</CardTitle>
            <CardDescription className="mt-1">Read from the running API, version {status.data.version}.</CardDescription>
          </div>
          <Badge tone={live ? "live" : "stub"}>{live ? "Live bundle" : "No live bundle"}</Badge>
        </CardHeader>
        {live ? (
          <Facts
            items={[
              ["Model name and version", `${live.run_id} (seed ${live.seed})`],
              ["Stages", `XGBoost screen, ${live.qubits}-qubit ${live.feature_map} QSVM (simulated)`],
              ["XGBoost checksum", live.xgboost_sha256],
              ["QSVM checksum", live.qsvm_sha256],
              ["Training dataset checksum", live.dataset_sha256],
              ["Split manifest checksum", live.split_manifest_sha256],
              ["QSVM routing", live.routing_band
                ? `Sent to QSVM when the XGBoost score is between ${percent.format(live.routing_band[0])} and ${percent.format(live.routing_band[1])}`
                : "Off. Only XGBoost is used."],
              ["Training date", missing],
              ["Evaluation date", missing],
              ["Test window", evidence.data
                ? `${count.format(evidence.data.test_transactions)} transactions, ${count.format(evidence.data.test_fraud)} frauds`
                : evidence.error ? "Evidence unavailable" : "Loading…"],
            ]}
          />
        ) : (
          <p className="m-0 text-sm text-muted">
            The API has no active model, so scores come from the labelled sample scorer. No model facts are shown.
          </p>
        )}
        <p className="mt-3 mb-0 text-xs text-muted">HQNN is an offline experiment and is not part of live scoring.</p>
      </Card>
      <Card>
        <CardTitle className="mb-2">Activation history</CardTitle>
        {status.data.activations.length === 0 ? (
          <p className="m-0 text-sm text-muted">No model has been activated on this server.</p>
        ) : (
          <TableScroll label="Model activation history">
            <Table>
              <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Action</TableHead><TableHead>Run</TableHead></TableRow></TableHeader>
              <TableBody>
                {status.data.activations.map((item) => (
                  <TableRow key={`${item.occurred_at}-${item.run_id}`}>
                    <TableCell>{when(item.occurred_at)}</TableCell><TableCell>{item.action}</TableCell><TableCell className="font-mono">{item.run_id}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        )}
      </Card>
      <AuditAccess status={status.data} />
      {token && <PredictionLog token={token} />}
    </div>
  );
}

function PredictionLog({ token }: { token: string }) {
  const [decision, setDecision] = useState("all");
  const [selected, setSelected] = useState<PredictionRecord>();
  const log = useSWR(["audit-predictions", token, decision], () => readPredictions(decision), once);
  const reviews = useSWR(["audit-reviews", token, "all"], () => readReviews("all"), once);
  const history = reviews.data?.items.filter((item) => item.request_id === selected?.request_id) ?? [];
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Prediction log</CardTitle>
          <CardDescription className="mt-1">
            {log.data ? `Latest ${count.format(log.data.items.length)} of ${count.format(log.data.total)} scored requests.` : "Scored requests."}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label>
            AI decision
            <select value={decision} onChange={(event) => setDecision(event.target.value)}>
              <option value="all">All</option><option value="review">Flag for review</option><option value="clear">Clear</option>
            </select>
          </label>
          <Button size="sm" variant="secondary" onClick={() => { void log.mutate(); void reviews.mutate(); }}>Refresh</Button>
        </div>
      </CardHeader>
      {!log.data ? (
        <ResourceState loading={!log.error} error={log.error} retry={() => void log.mutate()} />
      ) : log.data.items.length === 0 ? (
        <p className="m-0 text-sm text-muted">No predictions are recorded for this filter.</p>
      ) : (
        <TableScroll label="Prediction log">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Time</TableHead><TableHead>Risk score</TableHead><TableHead>AI decision</TableHead><TableHead>Route</TableHead><TableHead>Detail</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {log.data.items.map((item) => (
                <TableRow key={item.request_id} className={item.request_id === selected?.request_id ? "bg-wash" : undefined}>
                  <TableCell>{when(item.occurred_at)}{item.mode === "stub" && <Badge tone="stub" className="ml-2">Sample</Badge>}</TableCell>
                  <TableCell className="font-mono">{percent.format(item.final_score)}</TableCell>
                  <TableCell>{decisionLabel(item.decision)}</TableCell>
                  <TableCell>{routeLabels[item.route]}</TableCell>
                  <TableCell>
                    <Button size="sm" variant="ghost" aria-label={`Trace ${item.request_id}`} onClick={() => setSelected(item)}>Trace</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
      {selected && (
        <div className="mt-4 border-t border-rule pt-3">
          <Facts
            items={[
              ["Request ID", selected.request_id],
              ["Prediction time", when(selected.occurred_at)],
              ["Model bundle", selected.bundle_id],
              ["Policy", selected.policy_id],
              ["XGBoost score", percent.format(selected.classical_score)],
              ["QSVM score", selected.quantum_score === null ? "Not used" : percent.format(selected.quantum_score)],
              ["Final score and threshold", `${percent.format(selected.final_score)} against ${selected.threshold === null ? "no threshold" : percent.format(selected.threshold)}`],
              ["Routing reason", selected.route_reason],
              ["AI prediction", decisionLabel(selected.decision)],
              ["Human decisions", history.length
                ? history.map((item) => `${reviewActions[item.action].label} (${when(item.occurred_at)})`).join(", ")
                : "None in the latest 50 reviews"],
            ]}
          />
        </div>
      )}
    </Card>
  );
}

export function HumanOversight() {
  const status = useStatus();
  const token = useCredential();
  const flagged = useCases().slice().sort(byRisk);
  const [selectedId, setSelectedId] = useState("");
  const selected = flagged.find((item) => item.id === selectedId) ?? flagged[0];
  const { mutate } = useSWRConfig();
  const reloadHistory = () => void mutate((key) => Array.isArray(key) && key[0] === "audit-reviews");
  return (
    <div className="space-y-5">
      <AuditAccess status={status.data} />
      {!selected ? (
        <Card>
          <CardTitle className="mb-2">No flagged transactions</CardTitle>
          <p className="mt-0 text-sm text-muted">Cases appear here after the live stream or a batch flags a transaction in this browser.</p>
          <ButtonLink href="/stream" size="sm">Open live stream</ButtonLink>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Review a flagged transaction</CardTitle>
              <CardDescription className="mt-1">The model suggests. A person decides.</CardDescription>
            </div>
            <label>
              Case
              <select value={selected.id} onChange={(event) => setSelectedId(event.target.value)}>
                {flagged.map((item) => (
                  <option key={item.id} value={item.id}>{item.id} · {caseStatuses[item.status]}</option>
                ))}
              </select>
            </label>
          </CardHeader>
          <ReviewForm key={selected.id} item={selected} onRecorded={reloadHistory} />
        </Card>
      )}
      {token && <ReviewHistory token={token} />}
    </div>
  );
}

function ReviewForm({ item, onRecorded }: { item: FraudCase; onRecorded: () => void }) {
  const [comment, setComment] = useState(item.notes);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(action: ReviewAction) {
    setBusy(true);
    try {
      decideCase(item.id, reviewActions[action].status, comment);
      const outcome = await recordReview(item, action, comment);
      setMessage(outcome);
      if (outcome.startsWith("Recorded")) onRecorded();
    } catch (failure) {
      setMessage(failure instanceof Error ? failure.message : "The decision was not saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="border border-rule p-3">
          <h3 className="nc-eyebrow mt-0 mb-2">AI prediction</h3>
          <p className="m-0 text-sm">{decisionLabel(item.result.decision)} · risk score {percent.format(item.result.final_score)}</p>
          <p className="mt-1 mb-0 text-xs text-muted">{routeLabels[item.result.route]} · amount {item.amount.toFixed(2)}{item.recorded && " · recorded replay"}</p>
        </div>
        <div className="border border-rule p-3">
          <h3 className="nc-eyebrow mt-0 mb-2">Human decision</h3>
          <p className="m-0 text-sm">{item.status === "open" ? "Awaiting review" : caseStatuses[item.status]}</p>
          <p className="mt-1 mb-0 text-xs text-muted">
            {item.history.length ? `Last saved ${when(item.history[item.history.length - 1].at)}` : "No decision yet"}
          </p>
        </div>
      </div>
      <label>
        Analyst comment
        <textarea rows={3} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
      </label>
      <div className="actions m-0" role="group" aria-label="Review action">
        {(Object.keys(reviewActions) as ReviewAction[]).map((action) => (
          <Button key={action} size="sm" variant="secondary" disabled={busy} onClick={() => void decide(action)}>
            {reviewActions[action].label}
          </Button>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">Approve marks it genuine, Reject confirms fraud, Escalate asks for verification.</p>
      {message && <p role="status" className="m-0 text-sm">{message}</p>}
    </div>
  );
}

function ReviewHistory({ token }: { token: string }) {
  const [action, setAction] = useState("all");
  const reviews = useSWR(["audit-reviews", token, action], () => readReviews(action), once);
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Audit history</CardTitle>
          <CardDescription className="mt-1">Server records, newest first. Entries cannot be edited here.</CardDescription>
        </div>
        <label>
          Action
          <select value={action} onChange={(event) => setAction(event.target.value)}>
            <option value="all">All</option>
            {Object.entries(reviewActions).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select>
        </label>
      </CardHeader>
      {!reviews.data ? (
        <ResourceState loading={!reviews.error} error={reviews.error} retry={() => void reviews.mutate()} />
      ) : reviews.data.items.length === 0 ? (
        <p className="m-0 text-sm text-muted">No reviews are recorded for this filter.</p>
      ) : (
        <TableScroll label="Audit history">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Time</TableHead><TableHead>Case</TableHead><TableHead>AI prediction</TableHead><TableHead>Human decision</TableHead><TableHead>Comment</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {reviews.data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{when(item.occurred_at)}</TableCell>
                  <TableCell className="font-mono">{item.case_ref}<span className="block text-xs text-muted" title={item.analyst_id}>
                    {item.analyst_verified ? `User …${item.analyst_id.slice(-6)}` : `Unverified ${item.analyst_id.slice(0, 8)}`}
                  </span></TableCell>
                  <TableCell>{decisionLabel(item.ai_decision)} · {percent.format(item.ai_score)}
                    <span className="block text-xs text-muted">{item.ai_verified ? "Matches server log" : "Reported by browser"}</span>
                  </TableCell>
                  <TableCell>{reviewActions[item.action].label}</TableCell>
                  <TableCell>{item.comment || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
    </Card>
  );
}
