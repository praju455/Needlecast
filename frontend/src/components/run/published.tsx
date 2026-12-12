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
import {
  ConfusionGrid,
  KpiStrip,
  MeterBar,
  PipelineFlow,
  SplitTimeline,
} from "@/components/dashboard/primitives";
import { Badge, ModelBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import type { RunEvidence } from "@/lib/api";
import { count, inr, percent, smallPercent } from "@/lib/format";

type Section = "overview" | "data" | "reduction" | "comparison" | "diagnostics";
type Benchmark = RunEvidence["benchmark"][number];
const pages: Record<Section, [string, string, string]> = {
  overview: [
    "Fraud detection workspace",
    "Review held-out cascade metrics, split coverage, and decision pathways for the selected published run.",
    "01 · Published overview",
  ],
  data: [
    "Datasets",
    "Inspect ULB class balance and chronological split provenance.",
    "02 · Dataset splits",
  ],
  reduction: [
    "Feature reduction",
    "Inspect the fitted transformation and the ordered circuit inputs.",
    "03 · Projection",
  ],
  comparison: [
    "Model comparison",
    "Compare routing policies on the held-out ULB test split.",
    "05 · Benchmark",
  ],
  diagnostics: [
    "Diagnostics",
    "Inspect measured circuit, kernel, and gradient results.",
    "06 · Quantum diagnostics",
  ],
};

export function PublishedPage({ section }: { section: Section }) {
  const { data, isLoading, error, mutate } = usePublishedEvidence();
  const [title, description, eyebrow] = pages[section];
  return (
    <>
      <PageIntro
        eyebrow={eyebrow}
        title={title}
        description={description}
        aside={
          section === "overview" ? (
            <ButtonLink href="/scoring" variant="primary" size="sm" ticks>
              Score a transaction →
            </ButtonLink>
          ) : undefined
        }
      />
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
          <div className="flex flex-wrap items-center justify-between gap-3 border border-rule bg-surface px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-xs">
              <span>
                Run <strong className="text-ink">{data.run.run_id}</strong>
              </span>
              <span className="text-rule-strong">·</span>
              <span>
                Seed <strong className="text-ink">{data.run.seed}</strong>
              </span>
              <span className="text-rule-strong">·</span>
              <span>
                Features <strong className="text-ink">{data.run.feature_names.length}</strong> →{" "}
                <strong className="text-ink">{data.qubits.length} qubits</strong>
              </span>
            </div>
            <Badge tone={data.run.quantum_routing_enabled ? "live" : "info"}>
              {data.run.quantum_routing_enabled
                ? "Hybrid scoring policy"
                : "XGBoost-only scoring policy"}
            </Badge>
          </div>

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
  const policy = data.benchmark.find((row) => row.selected) ?? data.benchmark[0];
  const classical = data.benchmark.find((row) => row.routing_budget === 0);
  const ratio = data.test_fraud > 0 ? Math.round(data.test_transactions / data.test_fraud) : null;
  const totalRows = data.splits.reduce((acc, item) => acc + item.transactions, 0);

  return (
    <>
      <KpiStrip
        columns={4}
        items={[
          {
            label: "Held-out transactions",
            value: count.format(data.test_transactions),
            hint: `${count.format(data.test_fraud)} actual frauds in frozen test window`,
          },
          {
            label: "Held-out fraud prevalence",
            value: smallPercent.format(data.test_fraud / data.test_transactions),
            hint: ratio ? `1 positive per ${count.format(ratio)} records` : undefined,
          },
          {
            label: "Published policy average precision",
            value: policy ? policy.metrics.average_precision.toFixed(3) : "—",
            accent: true,
            hint: classical
              ? `XGBoost only: ${classical.metrics.average_precision.toFixed(3)} · Recall ${percent.format(policy?.metrics.recall ?? 0)}`
              : undefined,
          },
          {
            label: "Review alerts & reference cost",
            value: policy ? `${count.format(policy.metrics.alerts)} alerts` : "—",
            hint: policy
              ? `${inr.format(policy.test_cost_inr)} scenario cost · ${percent.format(policy.test_routed_share)} routed`
              : undefined,
          },
        ]}
      />

      <PipelineFlow
        steps={[
          {
            code: "01 · INTAKE",
            title: "Chronological splits",
            summary: "Time-ordered ULB partitions validated against SHA-256 dataset & split manifests.",
            metricLabel: "Rows",
            metricValue: totalRows > 0 ? count.format(totalRows) : count.format(data.test_transactions),
            href: "/data",
            tag: "Inspect →",
          },
          {
            code: "02 · PCA",
            title: `${data.reducer.toUpperCase()} circuit projection`,
            summary: "Train-fold fitted linear projection compresses transaction signals for circuit encoding.",
            metricLabel: "Mapping",
            metricValue: `${data.run.feature_names.length} → ${data.qubits.length} qubits`,
            href: "/reduction",
            tag: "Inspect →",
          },
          {
            code: "03 · SCREEN",
            title: "XGBoost full stream",
            summary: "Screens 100% of charges in sub-millisecond time at a validation-calibrated FPR cap.",
            metricLabel: "Baseline AP",
            metricValue: classical ? classical.metrics.average_precision.toFixed(3) : "—",
            href: "/comparison",
            tag: "Inspect →",
          },
          {
            code: "04 · BAND GATE",
            title: "Uncertainty band",
            summary: "Only borderline validation scores enter Stage 2 under the selected budget.",
            metricLabel: "Routed",
            metricValue: policy ? percent.format(policy.test_routed_share) : "0%",
            href: "/scoring",
            tag: "Inspect →",
            active: true,
          },
          {
            code: "05 · QSVM",
            title: "QSVM simulator & fallback",
            summary: "Statevector kernel similarity evaluates routed cases with deterministic classical fallback.",
            metricLabel: "Alignment",
            metricValue: data.kernel ? data.kernel.alignment.toFixed(3) : `${data.circuits.length} circuits`,
            href: "/diagnostics",
            tag: "Inspect →",
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-6">
          {policy ? (
            <ConfusionGrid
              title={`Selected policy (${policy.routing_budget === 0 ? "XGBoost only" : `${percent.format(policy.routing_budget)} budget`})`}
              tp={policy.metrics.true_positives}
              fp={policy.metrics.false_positives}
              fn={policy.metrics.false_negatives}
              tn={policy.metrics.true_negatives}
            />
          ) : (
            <Card>
              <CardTitle>Operational outcomes</CardTitle>
              <p className="mt-2 mb-0 text-sm text-muted">No selected policy found in benchmark data.</p>
            </Card>
          )}
        </div>

        <Card className="lg:col-span-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <CardTitle>Scoring pipeline & benchmark posture</CardTitle>
              <div className="flex flex-wrap gap-1.5">
                <ModelBadge family="classical" />
                <ModelBadge family="quantum" />
                <ModelBadge family="cascade" />
              </div>
            </div>
            <p className="text-sm text-muted leading-relaxed mb-3">
              XGBoost evaluates every transaction first. Only records whose calibrated risk falls
              inside the validation-selected uncertainty band are sent to the 8-qubit angle QSVM
              simulator. If the quantum stage times out, the classical threshold decides cleanly.
            </p>
            {classical && policy && (
              <div className="space-y-2.5 border-t border-rule pt-3">
                <MeterBar
                  label="XGBoost-only average precision"
                  valueLabel={classical.metrics.average_precision.toFixed(4)}
                  fraction={classical.metrics.average_precision}
                  tone="accent"
                />
                <MeterBar
                  label="Selected cascade average precision"
                  valueLabel={policy.metrics.average_precision.toFixed(4)}
                  fraction={policy.metrics.average_precision}
                  tone="ok"
                />
              </div>
            )}
          </div>
          <p className="m-0 font-mono text-[11.5px] text-muted border-t border-rule pt-3">
            Note: On held-out ULB windows, cascade and XGBoost alone perform very similarly.
            Needlecast reports this measured parity directly without claiming quantum advantage.
          </p>
        </Card>
      </div>
    </>
  );
}

function Dataset({ data }: { data: RunEvidence }) {
  const totalRows = data.splits.reduce((acc, row) => acc + row.transactions, 0);
  const totalFraud = data.splits.reduce((acc, row) => acc + row.fraud_transactions, 0);

  return (
    <>
      <KpiStrip
        columns={4}
        items={[
          {
            label: "Total stream transactions",
            value: totalRows > 0 ? count.format(totalRows) : count.format(data.test_transactions),
            hint: data.splits.length ? `${data.splits.length} chronological partitions` : "Held-out split summary",
          },
          {
            label: "Total fraud transactions",
            value: totalFraud > 0 ? count.format(totalFraud) : count.format(data.test_fraud),
            hint: "Rare positive target class",
          },
          {
            label: "Overall prevalence",
            value:
              totalRows > 0
                ? smallPercent.format(totalFraud / totalRows)
                : smallPercent.format(data.test_fraud / data.test_transactions),
            accent: true,
            hint: "Baseline trivial classifier catches 0% fraud",
          },
          {
            label: "Held-out window",
            value: count.format(data.test_transactions),
            hint: `${count.format(data.test_fraud)} frauds in frozen test split`,
          },
        ]}
      />

      {data.splits.length > 0 && (
        <SplitTimeline
          splits={data.splits.map((row) => ({
            window: row.window,
            rows: row.transactions,
            fraud: row.fraud_transactions,
            span: `${count.format(row.start_seconds)}s – ${count.format(row.end_seconds)}s`,
          }))}
        />
      )}

      <Card className="overflow-wrap">
        <CardTitle className="mb-3">ULB credit card fraud dataset</CardTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="border border-rule bg-elevated p-3">
            <div className="nc-eyebrow text-muted mb-1">Dataset SHA-256</div>
            <code className="font-mono text-[11.5px] text-ink break-all">{data.run.dataset_sha256}</code>
          </div>
          <div className="border border-rule bg-elevated p-3">
            <div className="nc-eyebrow text-muted mb-1">Split manifest SHA-256</div>
            <code className="font-mono text-[11.5px] text-ink break-all">
              {data.run.split_manifest_sha256}
            </code>
          </div>
        </div>
      </Card>

      {data.splits.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardTitle className="mb-3">Chronological split ledger</CardTitle>
            <Table
              label="Chronological splits"
              headers={["Window", "Transactions", "Fraud", "Prevalence", "Time range (s)"]}
              rows={data.splits.map((row) => [
                row.window,
                count.format(row.transactions),
                count.format(row.fraud_transactions),
                percent.format(row.fraud_transactions / row.transactions),
                `${count.format(row.start_seconds)}–${count.format(row.end_seconds)}`,
              ])}
            />
          </Card>
          <div className="lg:col-span-5">
            <BarChart
              title="Fraud by split"
              description="Recorded fraud counts in the frozen split manifest."
              data={data.splits.map((row) => ({ label: row.window, value: row.fraud_transactions }))}
            />
          </div>
        </div>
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
  const cumulativeVariance = data.explained_variance.reduce((acc, val) => acc + val, 0);
  const ratio =
    data.qubits.length > 0 ? (data.run.feature_names.length / data.qubits.length).toFixed(1) : "—";

  return (
    <>
      <KpiStrip
        columns={4}
        items={[
          {
            label: "Input predictors",
            value: data.run.feature_names.length,
            hint: "V1–V28 + calibrated transaction Amount",
          },
          {
            label: "Circuit qubits",
            value: data.qubits.length,
            accent: true,
            hint: "1 rotation angle per principal component",
          },
          {
            label: "Compression ratio",
            value: `${ratio}×`,
            hint: "Fitted strictly on chronological training fold",
          },
          {
            label: "Cumulative variance",
            value: data.explained_variance.length ? percent.format(cumulativeVariance) : "—",
            hint: "Fraction of input variance retained by top components",
          },
        ]}
      />

      <Card>
        <div className="grid grid-cols-1 gap-px border border-rule bg-rule md:grid-cols-3">
          <div className="bg-elevated p-4">
            <div className="nc-eyebrow text-muted">Stage 1 · Full vector</div>
            <div className="mt-1 font-mono text-lg font-medium text-ink">
              {data.run.feature_names.length} features
            </div>
            <p className="mt-1 mb-0 text-xs text-muted">
              Complete classical feature space scored directly by XGBoost.
            </p>
          </div>
          <div className="bg-elevated p-4">
            <div className="nc-eyebrow text-accent">Stage 2 · Reducer</div>
            <div className="mt-1 font-mono text-lg font-medium text-ink">
              {data.reducer.toUpperCase()} projection
            </div>
            <p className="mt-1 mb-0 text-xs text-muted">
              Zero-leakage linear transform plus quantile min-max rescaling.
            </p>
          </div>
          <div className="bg-elevated p-4">
            <div className="nc-eyebrow text-ok">Stage 3 · Angle map</div>
            <div className="mt-1 font-mono text-lg font-medium text-ink">
              {data.qubits.length} angles ∈ [0, π]
            </div>
            <p className="mt-1 mb-0 text-xs text-muted">
              Ordered R_Y rotation angles fed into the QSVM circuit wires.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardTitle className="mb-2">{data.reducer.toUpperCase()} transformation</CardTitle>
          <p className="text-sm text-muted mb-3">
            {data.run.feature_names.length} input features → {data.qubits.length} ordered circuit inputs
          </p>
          <TableScroll label="Reduced qubit mapping">
            <DataTable
              headers={["Qubit", "Reduced feature", "Explained share"]}
              rows={data.qubits.map((item, index) => [
                `q${index}`,
                item,
                data.explained_variance[index] !== undefined
                  ? percent.format(data.explained_variance[index])
                  : "—",
              ])}
            />
          </TableScroll>
        </Card>

        <div className="lg:col-span-6">
          {data.explained_variance.length > 0 && (
            <BarChart
              title="Explained variance"
              description="Variance captured by each fitted PCA component."
              data={data.explained_variance.map((value, index) => ({ label: data.qubits[index], value }))}
            />
          )}
        </div>
      </div>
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

  const costDelta =
    classical && hybrid ? classical.test_cost_inr - hybrid.test_cost_inr : null;

  return (
    <>
      {classical && hybrid && (
        <>
          <KpiStrip
            columns={4}
            items={[
              {
                label: "XGBoost baseline AP",
                value: classical.metrics.average_precision.toFixed(4),
                hint: `${count.format(classical.metrics.alerts)} review alerts · ${inr.format(classical.test_cost_inr)}`,
              },
              {
                label: `${label(hybrid)} AP`,
                value: hybrid.metrics.average_precision.toFixed(4),
                accent: true,
                hint: `${percent.format(hybrid.test_routed_share)} routed · ${count.format(hybrid.metrics.alerts)} alerts`,
              },
              {
                label: "Fraud recall parity",
                value: `${count.format(hybrid.metrics.true_positives)} / ${count.format(data.test_fraud)}`,
                hint: `XGBoost caught ${count.format(classical.metrics.true_positives)} frauds at frozen cap`,
              },
              {
                label: "Scenario cost delta",
                value:
                  costDelta === null
                    ? "—"
                    : `${costDelta >= 0 ? "+" : "−"}${inr.format(Math.abs(costDelta))}`,
                hint: "Positive saves cost vs. XGBoost-only reference cost",
              },
            ]}
          />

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

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 mt-4">
              <ConfusionGrid
                title="XGBoost only (baseline)"
                tp={classical.metrics.true_positives}
                fp={classical.metrics.false_positives}
                fn={classical.metrics.false_negatives}
                tn={classical.metrics.true_negatives}
              />
              <ConfusionGrid
                title={`Cascade (${label(hybrid)})`}
                tp={hybrid.metrics.true_positives}
                fp={hybrid.metrics.false_positives}
                fn={hybrid.metrics.false_negatives}
                tn={hybrid.metrics.true_negatives}
              />
            </div>
          </section>
        </>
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
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="nc-eyebrow text-muted">Operating curves</span>
            <p className="mt-1 mb-0 text-xs text-muted">
              Select a candidate policy below to inspect its precision-recall curve alongside routed volume.
            </p>
          </div>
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
        </div>
      </Card>

      <div className="grid-cards">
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
      </div>
    </>
  );
}

function Diagnostics({ data }: { data: RunEvidence }) {
  const [topic, setTopic] = useState("Circuits");
  const angleOverlap = data.circuits.find((row) => row.name === "angle" && row.depth === 2);
  return (
    <>
      <fieldset className="section-card bg-surface flex flex-wrap gap-2 items-center">
        <legend className="nc-eyebrow text-muted px-1">Diagnostic view</legend>
        {["Circuits", "Kernel", "HQNN", "Noise"].map((name) => (
          <label
            className="inline-flex flex-row items-center gap-2 border border-rule bg-elevated px-3 py-1.5 text-xs font-mono cursor-pointer hover:border-rule-strong has-[:checked]:border-accent has-[:checked]:bg-wash has-[:checked]:text-accent"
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
          <>
            <KpiStrip
              columns={3}
              items={[
                {
                  label: "Compiled feature maps",
                  value: data.circuits.length,
                  hint: "Measured on synthetic line topology",
                },
                {
                  label: "Angle overlap qubits",
                  value: angleOverlap ? angleOverlap.width : data.qubits.length,
                  accent: true,
                  hint: "Hardware-light product state without entanglers",
                },
                {
                  label: "Overlap raw gate count",
                  value: angleOverlap ? 2 * angleOverlap.width : "—",
                  hint: "One forward R_Y(θ) and one inverse R_Y(−φ) per wire",
                },
              ]}
            />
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
                <figure className="run-guidance mt-4 mb-0 border-t border-rule pt-4">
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
          </>
        ) : (
          <ResourceState empty emptyMessage="No compatible circuit report is available." />
        ))}

      {topic === "Kernel" &&
        (data.kernel ? (
          <>
            <KpiStrip
              columns={3}
              items={[
                {
                  label: "Feature map",
                  value: circuitMapLabel(data.kernel.name),
                  hint: "Kernel evaluation circuit family",
                },
                {
                  label: "Centered label alignment",
                  value: data.kernel.alignment.toFixed(4),
                  accent: true,
                  hint: "Higher indicates closer agreement with fraud vs. legitimate labels",
                },
                {
                  label: "Balanced sample size",
                  value: `${data.kernel.matrix.length} × ${data.kernel.matrix.length}`,
                  hint: "Class-sorted similarity matrix dimensions",
                },
              ]}
            />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <HeatmapChart
                  matrix={data.kernel.matrix}
                  classes={data.kernel.classes}
                  description={`Transaction similarities from the ${circuitMapLabel(data.kernel.name)} map for a balanced validation sample.`}
                />
              </div>
              <div className="lg:col-span-5 space-y-4">
                <BarChart
                  title="Kernel concentration"
                  description="Spread of similarity scores between different transactions, by qubit count. A smaller variance means the scores are closer together."
                  data={data.kernel.concentration}
                />
                <Card>
                  <CardTitle>
                    Centered label alignment{" "}
                    <strong className="text-accent">{data.kernel.alignment.toFixed(4)}</strong>
                  </CardTitle>
                  <p className="mt-1 mb-0 text-sm text-muted">
                    A higher value means the similarity pattern more closely agrees with the genuine
                    and fraud labels.
                  </p>
                </Card>
              </div>
            </div>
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
            <KpiStrip
              columns={3}
              items={[
                {
                  label: "Paired routed rows",
                  value: count.format(data.noise.paired_rows),
                  hint: `Simulator seed ${data.noise.seed}`,
                },
                {
                  label: "Ideal statevector recall",
                  value: percent.format(data.noise.ideal_recall),
                  accent: true,
                  hint: "Zero shot noise baseline across routed slice",
                },
                {
                  label: "Tested noise settings",
                  value: data.noise.scenarios.length,
                  hint: "Finite shots and depolarization sweeps",
                },
              ]}
            />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <Card className="lg:col-span-7">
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
              <div className="lg:col-span-5">
                <BarChart
                  title="Kernel error from finite shots"
                  description="Difference from ideal kernel similarities at each shot count. Lower is closer to ideal. Values average three simulator seeds with zero depolarization."
                  data={data.noise.scenarios
                    .filter((row) => row.depolarization === 0)
                    .map((row) => ({ label: count.format(row.shots), value: row.kernel_rmse }))}
                />
              </div>
            </div>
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
