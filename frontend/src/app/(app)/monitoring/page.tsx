"use client";

import { useState } from "react";
import useSWR from "swr";
import { BarChart } from "@/components/charts/charts";
import { PageIntro } from "@/components/common/page-intro";
import { KpiStrip } from "@/components/dashboard/primitives";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { clearActivity, maxEvents, summarizeActivity, useActivity } from "@/lib/activity";
import { readActiveRun } from "@/lib/api";
import { suggestionAgreement, useCases } from "@/lib/cases";
import { benchmarks } from "@/lib/benchmarks";
import { count, percent, smallPercent } from "@/lib/format";

async function checkApi() {
  const start = performance.now();
  const run = await readActiveRun();
  return { run, elapsed: performance.now() - start };
}

const ms = (value: number | null) => (value === null ? "—" : `${value.toFixed(value < 10 ? 2 : 0)} ms`);

export default function MonitoringPage() {
  const events = useActivity();
  const agreement = suggestionAgreement(useCases());
  const api = useSWR("monitor-api", checkApi, { refreshInterval: 30_000, shouldRetryOnError: false });
  const [choice, setChoice] = useState<"live" | "recorded">();
  const source = choice ?? (events.some((event) => !event.recorded) || !events.length ? "live" : "recorded");
  const summary = summarizeActivity(events.filter((event) => event.recorded === (source === "recorded")));
  const reference = benchmarks.ulb.curves;
  const referenceRun = reference?.runs.find((run) => run.seed === 42);

  return (
    <>
      <PageIntro
        eyebrow="10 · Analyst desk"
        title="Monitoring"
        description="Track alert volume, QSVM usage, fallbacks, and response time for transactions scored from this browser."
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3" role="status">
            <Badge tone={api.error ? "danger" : api.data ? "ok" : "default"}>
              {api.error ? "API offline" : api.data ? "API online" : "Checking API"}
            </Badge>
            <span className="text-sm text-muted">
              {api.error
                ? "Live scoring is unavailable. The recorded stream still works."
                : api.data && `${api.data.run.run_id} answered in ${ms(api.data.elapsed)}. QSVM routing is ${api.data.run.quantum_routing_enabled ? "on" : "off"}.`}
            </span>
          </div>
          <Button size="sm" variant="secondary" disabled={api.isValidating} onClick={() => void api.mutate()}>Check now</Button>
        </div>
      </Card>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label>
          Activity
          <select value={source} onChange={(event) => setChoice(event.target.value as "live" | "recorded")}>
            <option value="live">Live scoring</option>
            <option value="recorded">Recorded replay</option>
          </select>
        </label>
        <Button
          size="sm"
          variant="ghost"
          disabled={!events.length}
          onClick={() => { if (window.confirm("Delete the live and recorded activity log from this browser?")) clearActivity(); }}
        >
          Clear activity
        </Button>
      </div>
      {summary.scored + summary.failed === 0 ? (
        <Card>
          <CardTitle className="mb-2">No activity yet</CardTitle>
          <p className="text-sm text-muted mt-0">Run the stream or score a batch to fill this page.</p>
          <ButtonLink href="/stream" size="sm">Open live stream</ButtonLink>
        </Card>
      ) : (
        <>
          <KpiStrip
            items={[
              { label: "Flagged", value: percent.format(summary.flaggedShare), hint: `${count.format(summary.flagged)} of ${count.format(summary.scored)} scored` },
              { label: "Sent to QSVM", value: percent.format(summary.quantumShare), accent: true, hint: `${count.format(summary.quantum)} second opinions` },
              { label: "Fallbacks", value: percent.format(summary.fallbackShare), hint: `${count.format(summary.fallbacks)} used XGBoost after a QSVM failure` },
              { label: "Failed requests", value: count.format(summary.failed), hint: "Requests that returned no score" },
            ]}
          />
          <KpiStrip
            items={[
              { label: "Model time, median", value: ms(summary.modelP50), hint: source === "recorded" ? "Measured when recorded" : "XGBoost and QSVM stages" },
              { label: "Model time, p95", value: ms(summary.modelP95), hint: "95% finished within this time" },
              { label: "Response time, median", value: ms(summary.responseP50), hint: source === "recorded" ? "Replay makes no requests" : "Includes the network" },
              { label: "Response time, p95", value: ms(summary.responseP95), hint: source === "recorded" ? "Replay makes no requests" : "Includes the network" },
            ]}
          />
          <div className="grid-cards">
            <BarChart title="Alert volume" description="Transactions flagged in each group of 10, oldest to newest." data={summary.volume} />
            <BarChart
              title="Decision path"
              description="How each transaction was scored."
              data={[
                { label: "XGBoost only", value: summary.classicalOnly },
                { label: "QSVM", value: summary.quantum },
                { label: "Fallback", value: summary.fallbacks },
              ]}
            />
          </div>
          {reference && referenceRun && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Alert rate check</CardTitle>
                  <CardDescription className="mt-1">
                    This activity flagged {percent.format(summary.flaggedShare)}. The seed-42 hybrid flagged{" "}
                    {smallPercent.format(referenceRun.hybrid.frozen_reviews / reference.test_transactions)} of the held-out ULB test.
                  </CardDescription>
                </div>
              </CardHeader>
              <p className="text-sm text-muted m-0">
                The demo rows include many suspicious patterns on purpose, so a higher rate is expected here. In a pilot, a jump like this would prompt a check for changed transaction patterns.
              </p>
            </Card>
          )}
        </>
      )}
      {agreement.decided > 0 && (
        <Card>
          <CardTitle className="mb-2">Analyst and suggested verdict</CardTitle>
          <p className="m-0 text-sm">
            {agreement.compared
              ? `The analyst agreed with ${count.format(agreement.agreed)} of ${count.format(agreement.compared)} clear suggestions.`
              : "No decided case had a clear suggestion to compare."}
            {agreement.checks > 0 && ` ${count.format(agreement.checks)} decided ${agreement.checks === 1 ? "case" : "cases"} had asked for more checks.`}
          </p>
          <p className="muted mt-2 mb-0 text-xs">This measures agreement, not accuracy.</p>
        </Card>
      )}
      <p className="muted text-xs">Shows up to the latest {count.format(maxEvents)} events in this browser. A deployment would collect these measures on the server for all analysts.</p>
    </>
  );
}
