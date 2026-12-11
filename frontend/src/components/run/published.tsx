"use client";

import { useState, type ReactNode } from "react";

import {
  BarChart,
  DataTable,
  HeatmapChart,
  LineBandChart,
  PolicyMetricChart,
  PRCurveChart,
} from "@/components/charts/charts";
import { CircuitLegend, circuitMapLabel } from "@/components/charts/circuit-legend";
import { usePublishedEvidence } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { Badge, ModelBadge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import type { RunEvidence } from "@/lib/api";
import { count, inr, percent, smallPercent } from "@/lib/format";

type Section = "overview" | "data" | "reduction" | "comparison" | "diagnostics";
type Benchmark = RunEvidence["benchmark"][number];
const pages: Record<Section, [string, string, string]> = {
  overview: ["Fraud detection workspace", "Review held-out results for the selected published run.", "01 · Published overview"],
  data: ["Datasets", "Inspect ULB class balance and chronological split provenance.", "02 · Dataset splits"],
  reduction: ["Feature reduction", "Inspect the fitted transformation and the ordered circuit inputs.", "03 · Projection"],
  comparison: ["Model comparison", "Compare routing policies on the held-out ULB test split.", "05 · Benchmark"],
  diagnostics: ["Diagnostics", "Inspect measured circuit, kernel, and gradient results.", "06 · Quantum diagnostics"],
};

export function PublishedPage({ section }: { section: Section }) {
  const { data, isLoading, error, mutate } = usePublishedEvidence();
  const [title, description, eyebrow] = pages[section];
  return (
    <>
      <PageIntro eyebrow={eyebrow} title={title} description={description} />
      {error || !data ? (
        <ResourceState
          error={error}
          loading={isLoading}
          empty
          emptyMessage="No published run is available."
          retry={() => void mutate()}
        />
      ) : (
        <>
          <Card className="run-meta bg-elevated">
            <span className="font-mono text-xs">
              Run <strong className="text-ink">{data.run.run_id}</strong>
            </span>
            <span className="font-mono text-xs">
              Seed <strong className="text-ink">{data.run.seed}</strong>
            </span>
            <Badge tone={data.run.quantum_routing_enabled ? "live" : "info"}>
              {data.run.quantum_routing_enabled ? "Hybrid scoring policy" : "XGBoost-only scoring policy"}
            </Badge>
          </Card>
          {section === "overview" && <Overview data={data} />}
          {section === "data" && <Dataset data={data} />}
          {section === "reduction" && <Reduction data={data} />}
          {section === "comparison" && <Comparison key={data.run.run_id} data={data} />}
          {section === "diagnostics" && <Diagnostics data={data} />}
        </>
      )}
    </>
  );
}

function Overview({ data }: { data: RunEvidence }) {
  const policy = data.benchmark.find((row) => row.selected);
  return (
    <div className="grid-cards">
      <Card className="metric">
        <span className="nc-eyebrow text-muted">Held-out transactions</span>
        <strong>{count.format(data.test_transactions)}</strong>
      </Card>
      <Card className="metric">
        <span className="nc-eyebrow text-muted">Held-out fraud prevalence</span>
        <strong>{percent.format(data.test_fraud / data.test_transactions)}</strong>
      </Card>
      {policy && (
        <Card className="metric">
          <span className="nc-eyebrow text-muted">Published policy average precision</span>
          <strong className="text-accent">{policy.metrics.average_precision.toFixed(3)}</strong>
        </Card>
      )}
    </div>
  );
}

function Dataset({ data }: { data: RunEvidence }) {
  return (
    <>
      <Card className="overflow-wrap">
        <CardTitle className="mb-3">ULB credit card fraud dataset</CardTitle>
        <p className="text-xs text-muted mb-1">
          Dataset SHA-256 <code className="font-mono text-ink">{data.run.dataset_sha256}</code>
        </p>
        <p className="text-xs text-muted m-0">
          Split manifest SHA-256{" "}
          <code className="font-mono text-ink">{data.run.split_manifest_sha256}</code>
        </p>
      </Card>
      {data.splits.length ? (
        <>
          <Card>
            <Table
              label="Chronological splits"
              headers={["Window", "Transactions", "Fraud", "Prevalence", "Time range (s)"]}
              rows={data.splits.map((row) => [
                row.window,
                count.format(row.transactions),
                count.format(row.fraud_transactions),
                percent.format(row.fraud_transactions / row.transactions),
                `${row.start_seconds}–${row.end_seconds}`,
              ])}
            />
          </Card>
          <BarChart
            title="Fraud by split"
            description="Recorded fraud counts in the frozen split manifest."
            data={data.splits.map((row) => ({ label: row.window, value: row.fraud_transactions }))}
          />
        </>
      ) : (
        <ResourceState
          empty
          emptyMessage={`The split manifest is unavailable. The published test split has ${count.format(data.test_transactions)} transactions and ${count.format(data.test_fraud)} fraud cases.`}
        />
      )}
    </>
  );
}

function Reduction({ data }: { data: RunEvidence }) {
  return (
    <>
      <Card>
        <CardTitle className="mb-2">{data.reducer.toUpperCase()} transformation</CardTitle>
        <p className="text-sm text-muted mb-3">
          {data.run.feature_names.length} input features → {data.qubits.length} ordered circuit inputs
        </p>
        <TableScroll label="Reduced qubit mapping">
          <DataTable
            headers={["Qubit", "Reduced feature"]}
            rows={data.qubits.map((item, index) => [index, item])}
          />
        </TableScroll>
      </Card>
      {data.explained_variance.length > 0 && (
        <BarChart
          title="Explained variance"
          description="Variance captured by each fitted PCA component."
          data={data.explained_variance.map((value, index) => ({ label: data.qubits[index], value }))}
        />
      )}
    </>
  );
}

const sorting = {
  budget: "Routing budget",
  ap: "Average precision",
  recall: "Recall",
  cost: "Reference cost",
} as const;
const ordering: Record<keyof typeof sorting, (a: Benchmark, b: Benchmark) => number> = {
  budget: (a, b) => a.routing_budget - b.routing_budget,
  ap: (a, b) => b.metrics.average_precision - a.metrics.average_precision,
  recall: (a, b) => b.metrics.recall - a.metrics.recall,
  cost: (a, b) => a.test_cost_inr - b.test_cost_inr,
};
const label = (row: Benchmark) =>
  row.routing_budget === 0 ? "XGBoost only" : `${percent.format(row.routing_budget)} budget`;

function Comparison({ data }: { data: RunEvidence }) {
  const [sort, setSort] = useState<keyof typeof sorting>("budget");
  const [curve, setCurve] = useState("");
  const [hybridBudget, setHybridBudget] = useState("");
  const active =
    data.benchmark.find((row) => String(row.routing_budget) === curve) ??
    data.benchmark.find((row) => row.selected) ??
    data.benchmark[0];
  if (!active) return <ResourceState empty emptyMessage="No measured benchmark policies are available." />;
  const rows = [...data.benchmark].sort(ordering[sort]);
  const classical = data.benchmark.find((row) => row.routing_budget === 0);
  const hybrids = data.benchmark.filter((row) => row.routing_budget > 0).sort(ordering.budget);
  const hybrid =
    hybrids.find((row) => String(row.routing_budget) === hybridBudget) ??
    hybrids.find((row) => row.selected) ??
    hybrids[0];
  return (
    <>
      {classical && hybrid && (
        <section aria-labelledby="classical-hybrid-comparison">
          <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
            <CardTitle id="classical-hybrid-comparison">Classical vs. hybrid QSVM</CardTitle>
            <label className="max-w-xs">
              Hybrid routing budget
              <select
                value={String(hybrid.routing_budget)}
                onChange={(event) => setHybridBudget(event.target.value)}
              >
                {hybrids.map((row) => (
                  <option key={row.routing_budget} value={row.routing_budget}>
                    {label(row)}{row.selected ? " · Published" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid-cards">
            <PolicyMetricChart
              title="Average precision"
              description="Fraud ranking on the held-out test set."
              classical={classical.metrics.average_precision}
              hybrid={hybrid.metrics.average_precision}
              maximum={1}
              formatValue={(value) => value.toFixed(4)}
            />
            <PolicyMetricChart
              title="Fraud cases caught"
              description={`Frozen thresholds · ${count.format(classical.metrics.alerts)} XGBoost alerts, ${count.format(hybrid.metrics.alerts)} hybrid alerts.`}
              classical={classical.metrics.true_positives}
              hybrid={hybrid.metrics.true_positives}
              maximum={Math.max(1, data.test_fraud)}
              formatValue={(value) => `${count.format(value)} of ${count.format(data.test_fraud)}`}
            />
          </div>
        </section>
      )}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <CardTitle>Benchmark metrics</CardTitle>
            <p className="text-xs text-muted mt-1 mb-0 font-mono">
              {count.format(data.test_transactions)} test transactions · {count.format(data.test_fraud)} fraud cases
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <ModelBadge family="classical" />
            <ModelBadge family="cascade" />
          </div>
        </div>
        <label className="mb-3 max-w-xs">
          Sort by
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as keyof typeof sorting)}
          >
            {Object.entries(sorting).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Table
          label="Benchmark results"
          headers={[
            "Policy",
            "AP",
            "Fraud recall",
            "Test FPR",
            `ROC recall at ${percent.format(data.validation_fpr_cap)} FPR`,
            "Review alerts",
            "Reference cost",
          ]}
          rows={rows.map((row) => [
            `${label(row)}${row.selected ? " · Published" : ""}`,
            row.metrics.average_precision.toFixed(3),
            percent.format(row.metrics.recall),
            smallPercent.format(row.metrics.false_positive_rate),
            percent.format(row.test_roc_recall_at_fpr_cap),
            count.format(row.metrics.alerts),
            inr.format(row.test_cost_inr),
          ])}
        />
        <p className="muted run-guidance text-xs mb-0">
          Fraud recall and reviews use frozen thresholds. ROC recall evaluates ranking at the stated
          FPR cap. Reference cost uses the illustrative INR scenario.
        </p>
      </Card>
      <Card>
        <label className="max-w-xs">
          Curve policy
          <select
            value={String(active.routing_budget)}
            onChange={(event) => setCurve(event.target.value)}
          >
            {data.benchmark.map((row) => (
              <option key={row.routing_budget} value={row.routing_budget}>
                {label(row)}
              </option>
            ))}
          </select>
        </label>
      </Card>
      <PRCurveChart
        description={`Recorded test curve for ${label(active)}.`}
        points={active.precision_recall.recall.map((x, i) => ({
          x,
          y: active.precision_recall.precision[i],
        }))}
      />
      <LineBandChart
        title="Recall vs quantum load"
        description="Observed routed share and fraud recall for the frozen candidate policies."
        points={[...data.benchmark]
          .sort((a, b) => a.test_routed_share - b.test_routed_share)
          .map((row) => ({ x: row.test_routed_share, y: row.metrics.recall }))}
        xLabel="Routed share"
        yLabel="Fraud recall"
      />
    </>
  );
}

function Diagnostics({ data }: { data: RunEvidence }) {
  const [topic, setTopic] = useState("Circuits");
  const angleOverlap = data.circuits.find((row) => row.name === "angle" && row.depth === 2);
  return (
    <>
      <fieldset className="section-card actions">
        <legend className="nc-eyebrow text-muted px-1">Diagnostic view</legend>
        {["Circuits", "Kernel", "HQNN", "Noise"].map((name) => (
          <label
            className="inline-flex flex-row items-center gap-2 rounded-xs border border-rule bg-elevated px-3 py-1.5 text-xs font-mono cursor-pointer"
            key={name}
          >
            <input
              type="radio"
              name="published-diagnostic"
              value={name}
              checked={name === topic}
              onChange={() => setTopic(name)}
            />
            {name}
          </label>
        ))}
      </fieldset>

      {topic === "Circuits" &&
        (data.circuits.length ? (
          <Card>
            <CardTitle className="mb-3">Circuit register</CardTitle>
            <Table
              label="Circuit counts"
              headers={["Map", "Qubits", "Raw depth", "Transpiled depth", "Two-qubit gates"]}
              rows={data.circuits.map((row) => [
                circuitMapLabel(row.name),
                row.width,
                row.depth,
                row.transpiled_depth,
                row.two_qubit_gates,
              ])}
            />
            <div className="mt-3">
              <CircuitLegend names={data.circuits.map((row) => row.name)} />
            </div>
            {angleOverlap && (
              <figure className="run-guidance mt-4 mb-0">
                <figcaption className="font-mono text-xs text-ink">
                  <strong>Angle-map overlap circuit</strong> · {angleOverlap.width} qubits,{" "}
                  {2 * angleOverlap.width} raw gates
                </figcaption>
                <p className="muted text-xs mt-1">
                  Each wire is a qubit. Rᵧ is a rotation around the Y axis. θ encodes a feature
                  from the transaction being scored, and −φ reverses the matching rotation for
                  the support example.
                </p>
                <ol className="circuit-wires" aria-label="Qubit wires and their Y rotations">
                  {Array.from({ length: angleOverlap.width }, (_, wire) => (
                    <li key={wire}>
                      <span>q{wire}</span>
                      <span className="circuit-wire" />
                      <span className="circuit-gate">
                        R<sub>Y</sub>(θ<sub>{wire}</sub>)
                      </span>
                      <span className="circuit-wire" />
                      <span className="circuit-gate">
                        R<sub>Y</sub>(−φ<sub>{wire}</sub>)
                      </span>
                      <span className="circuit-wire" />
                    </li>
                  ))}
                </ol>
              </figure>
            )}
          </Card>
        ) : (
          <ResourceState empty emptyMessage="No compatible circuit report is available." />
        ))}

      {topic === "Kernel" &&
        (data.kernel ? (
          <>
            <HeatmapChart
              matrix={data.kernel.matrix}
              classes={data.kernel.classes}
              description={`Transaction similarities from the ${circuitMapLabel(data.kernel.name)} map for a balanced validation sample.`}
            />
            <BarChart
              title="Kernel concentration"
              description="Spread of similarity scores between different transactions, by qubit count. A smaller variance means the scores are closer together."
              data={data.kernel.concentration}
            />
            <Card>
              <CardTitle>Centered label alignment <strong className="text-accent">{data.kernel.alignment.toFixed(4)}</strong></CardTitle>
              <p className="mt-1 mb-0 text-sm text-muted">
                A higher value means the similarity pattern more closely agrees with the genuine and fraud labels.
              </p>
            </Card>
          </>
        ) : (
          <ResourceState empty emptyMessage="No compatible kernel report is available." />
        ))}

      {topic === "HQNN" &&
        (data.hqnn_gradients.length ? (
          <BarChart
            title="Gradient variance"
            description="Measured HQNN gradient variance by layer for the published seed and weighted BCE."
            data={data.hqnn_gradients}
          />
        ) : (
          <ResourceState empty emptyMessage="No compatible HQNN report is available." />
        ))}

      {topic === "Noise" &&
        (data.noise ? (
          <>
            <Card>
              <CardTitle className="mb-2">Paired shot and noise sensitivity</CardTitle>
              <p className="font-mono text-xs text-muted mb-3">
                Seed {data.noise.seed} · {count.format(data.noise.paired_rows)} paired routed
                transactions · ideal recall {percent.format(data.noise.ideal_recall)}
              </p>
              <Table
                label="Paired shot measurements"
                headers={["Depolarization", "Shots", "Kernel RMSE", "Fraud recall", "Mean review flips"]}
                rows={data.noise.scenarios.map((row) => [
                  percent.format(row.depolarization),
                  count.format(row.shots),
                  row.kernel_rmse.toFixed(4),
                  percent.format(row.recall),
                  row.mean_review_flips.toFixed(1),
                ])}
              />
              <p className="muted run-guidance text-xs mb-0">
                Recall uses the full ULB test split. The shot model simulates the overlap measurement
                on each routed record.
              </p>
            </Card>
            <BarChart
              title="Kernel error from finite shots"
              description="Difference from ideal kernel similarities at each shot count. Lower is closer to ideal. Values average three simulator seeds with zero depolarization."
              data={data.noise.scenarios
                .filter((row) => row.depolarization === 0)
                .map((row) => ({ label: count.format(row.shots), value: row.kernel_rmse }))}
            />
          </>
        ) : (
          <ResourceState empty emptyMessage="This run has no recorded noise or shot-sensitivity results." />
        ))}
    </>
  );
}

function Table({
  label,
  headers,
  rows,
}: {
  label: string;
  headers: string[];
  rows: ReactNode[][];
}) {
  return (
    <TableScroll label={label}>
      <DataTable headers={headers} rows={rows} />
    </TableScroll>
  );
}
