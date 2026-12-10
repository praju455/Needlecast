"use client";

import { useState, type ReactNode } from "react";

import { BarChart, DataTable, HeatmapChart, LineBandChart, PRCurveChart } from "@/components/charts/charts";
import { usePublishedEvidence } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { Card } from "@/components/ui/card";
import type { RunEvidence } from "@/lib/api";
import { count, inr, percent, smallPercent } from "@/lib/format";

type Section = "overview" | "data" | "reduction" | "comparison" | "diagnostics";
type Benchmark = RunEvidence["benchmark"][number];
const pages: Record<Section, [string, string]> = {
  overview: ["Fraud detection workspace", "Review held-out results for the selected published run."],
  data: ["Datasets", "Inspect ULB class balance and chronological split provenance."],
  reduction: ["Feature reduction", "Inspect the fitted transformation and the ordered circuit inputs."],
  comparison: ["Model comparison", "Compare routing policies on the held-out ULB test split."],
  diagnostics: ["Diagnostics", "Inspect measured circuit, kernel, and gradient results."],
};

export function PublishedPage({ section }: { section: Section }) {
  const { data, isLoading, error, mutate } = usePublishedEvidence();
  const [title, description] = pages[section];
  return <>
    <PageIntro title={title} description={description} />
    {error || !data ? <ResourceState error={error} loading={isLoading} empty
      emptyMessage="No published run is available." retry={() => void mutate()} /> : <>
      <Card className="run-meta">
        <span>Run <strong>{data.run.run_id}</strong></span>
        <span>Seed <strong>{data.run.seed}</strong></span>
        <span>{data.run.quantum_routing_enabled ? "Hybrid scoring policy" : "XGBoost-only scoring policy"}</span>
      </Card>
      {section === "overview" && <Overview data={data} />}
      {section === "data" && <Dataset data={data} />}
      {section === "reduction" && <Reduction data={data} />}
      {section === "comparison" && <Comparison key={data.run.run_id} data={data} />}
      {section === "diagnostics" && <Diagnostics data={data} />}
    </>}
  </>;
}

function Overview({ data }: { data: RunEvidence }) {
  const policy = data.benchmark.find(row => row.selected);
  return <div className="grid-cards">
    <Card className="metric"><span>Held-out transactions</span><strong>{count.format(data.test_transactions)}</strong></Card>
    <Card className="metric"><span>Held-out fraud prevalence</span><strong>{percent.format(data.test_fraud / data.test_transactions)}</strong></Card>
    {policy && <Card className="metric"><span>Published policy average precision</span><strong>{policy.metrics.average_precision.toFixed(3)}</strong></Card>}
  </div>;
}

function Dataset({ data }: { data: RunEvidence }) {
  return <>
    <Card className="overflow-wrap">
      <h2>ULB credit card fraud dataset</h2>
      <p>Dataset SHA-256 <code>{data.run.dataset_sha256}</code></p>
      <p>Split manifest SHA-256 <code>{data.run.split_manifest_sha256}</code></p>
    </Card>
    {data.splits.length ? <>
      <Card>
        <Table label="Chronological splits" headers={["Window", "Transactions", "Fraud", "Prevalence", "Time range (s)"]}
          rows={data.splits.map(row => [row.window, count.format(row.transactions), count.format(row.fraud_transactions),
            percent.format(row.fraud_transactions / row.transactions), `${row.start_seconds}–${row.end_seconds}`])} />
      </Card>
      <BarChart title="Fraud by split" description="Recorded fraud counts in the frozen split manifest."
        data={data.splits.map(row => ({ label: row.window, value: row.fraud_transactions }))} />
    </> : <ResourceState empty emptyMessage={`The split manifest is unavailable. The published test split has ${count.format(data.test_transactions)} transactions and ${count.format(data.test_fraud)} fraud cases.`} />}
  </>;
}

function Reduction({ data }: { data: RunEvidence }) {
  return <>
    <Card>
      <h2>{data.reducer.toUpperCase()} transformation</h2>
      <p>{data.run.feature_names.length} input features → {data.qubits.length} ordered circuit inputs</p>
      <DataTable headers={["Qubit", "Reduced feature"]} rows={data.qubits.map((item, index) => [index, item])} />
    </Card>
    {data.explained_variance.length > 0 && <BarChart title="Explained variance"
      description="Variance captured by each fitted PCA component."
      data={data.explained_variance.map((value, index) => ({ label: data.qubits[index], value }))} />}
  </>;
}

const sorting = { budget: "Routing budget", ap: "Average precision", recall: "Recall", cost: "Reference cost" } as const;
const ordering: Record<keyof typeof sorting, (a: Benchmark, b: Benchmark) => number> = {
  budget: (a, b) => a.routing_budget - b.routing_budget,
  ap: (a, b) => b.metrics.average_precision - a.metrics.average_precision,
  recall: (a, b) => b.metrics.recall - a.metrics.recall,
  cost: (a, b) => a.test_cost_inr - b.test_cost_inr,
};
const label = (row: Benchmark) => row.routing_budget === 0 ? "XGBoost only" : `${percent.format(row.routing_budget)} budget`;

function Comparison({ data }: { data: RunEvidence }) {
  const [sort, setSort] = useState<keyof typeof sorting>("budget");
  const [curve, setCurve] = useState("");
  const active = data.benchmark.find(row => String(row.routing_budget) === curve)
    ?? data.benchmark.find(row => row.selected) ?? data.benchmark[0];
  if (!active) return <ResourceState empty emptyMessage="No measured benchmark policies are available." />;
  const rows = [...data.benchmark].sort(ordering[sort]);
  return <>
    <Card>
      <h2>Benchmark metrics</h2>
      <p>{count.format(data.test_transactions)} test transactions · {count.format(data.test_fraud)} fraud cases</p>
      <label>Sort by<select value={sort} onChange={event => setSort(event.target.value as keyof typeof sorting)}>
        {Object.entries(sorting).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <Table label="Benchmark results"
        headers={["Policy", "AP", "Fraud recall", "Test FPR", `ROC recall at ${percent.format(data.validation_fpr_cap)} FPR`, "Review alerts", "Reference cost"]}
        rows={rows.map(row => [`${label(row)}${row.selected ? " · Published" : ""}`,
          row.metrics.average_precision.toFixed(3), percent.format(row.metrics.recall), smallPercent.format(row.metrics.false_positive_rate),
          percent.format(row.test_roc_recall_at_fpr_cap), count.format(row.metrics.alerts), inr.format(row.test_cost_inr)])} />
      <p className="muted run-guidance">Fraud recall and reviews use frozen thresholds. ROC recall evaluates ranking at the stated FPR cap. Reference cost uses the illustrative INR scenario.</p>
    </Card>
    <Card>
      <label>Curve policy
        <select value={String(active.routing_budget)} onChange={event => setCurve(event.target.value)}>
          {data.benchmark.map(row => <option key={row.routing_budget} value={row.routing_budget}>{label(row)}</option>)}
        </select>
      </label>
    </Card>
    <PRCurveChart description={`Recorded test curve for ${label(active)}.`}
      points={active.precision_recall.recall.map((x, i) => ({ x, y: active.precision_recall.precision[i] }))} />
    <LineBandChart title="Recall vs quantum load" description="Observed routed share and fraud recall for the frozen candidate policies."
      points={[...data.benchmark].sort((a, b) => a.test_routed_share - b.test_routed_share)
        .map(row => ({ x: row.test_routed_share, y: row.metrics.recall }))}
      xLabel="Routed share" yLabel="Fraud recall" />
  </>;
}

function Diagnostics({ data }: { data: RunEvidence }) {
  const [topic, setTopic] = useState("Circuits");
  const angleOverlap = data.circuits.find(row => row.name === "angle" && row.depth === 2);
  return <>
    <fieldset className="section-card actions">
      <legend>Diagnostic view</legend>
      {["Circuits", "Kernel", "HQNN", "Noise"].map(name => <label className="inline-flex items-center gap-2" key={name}>
        <input type="radio" name="published-diagnostic" value={name} checked={name === topic} onChange={() => setTopic(name)} />
        {name}
      </label>)}
    </fieldset>
    {topic === "Circuits" && (data.circuits.length ? <Card>
      <h2>Circuit register</h2>
      <Table label="Circuit counts" headers={["Map", "Qubits", "Raw depth", "Transpiled depth", "Two-qubit gates"]}
        rows={data.circuits.map(row => [row.name, row.width, row.depth, row.transpiled_depth, row.two_qubit_gates])} />
      {angleOverlap && <figure className="run-guidance">
        <figcaption><strong>Angle-map overlap circuit</strong> · {angleOverlap.width} qubits, {2 * angleOverlap.width} raw gates</figcaption>
        <p className="muted">Each wire encodes one reduced feature, then applies the inverse rotation for a support example.</p>
        <ol className="circuit-wires" aria-label="Qubit wires and their Y rotations">
          {Array.from({ length: angleOverlap.width }, (_, wire) => <li key={wire}>
            <span>q{wire}</span><span className="circuit-wire" />
            <span className="circuit-gate">R<sub>Y</sub>(θ<sub>{wire}</sub>)</span><span className="circuit-wire" />
            <span className="circuit-gate">R<sub>Y</sub>(−φ<sub>{wire}</sub>)</span><span className="circuit-wire" />
          </li>)}
        </ol>
      </figure>}
    </Card> : <ResourceState empty emptyMessage="No compatible circuit report is available." />)}
    {topic === "Kernel" && (data.kernel ? <>
      <HeatmapChart matrix={data.kernel.matrix} tableSize={data.kernel.matrix.length}
        description={`Measured ${data.kernel.name} kernel similarities for a balanced validation sample, ordered by class.`} />
      <BarChart title="Kernel concentration" description="Measured off-diagonal kernel variance by qubit width." data={data.kernel.concentration} />
      <Card>Centered label alignment {data.kernel.alignment.toFixed(4)}</Card>
    </> : <ResourceState empty emptyMessage="No compatible kernel report is available." />)}
    {topic === "HQNN" && (data.hqnn_gradients.length
      ? <BarChart title="Gradient variance" description="Measured HQNN gradient variance by layer for the published seed and weighted BCE." data={data.hqnn_gradients} />
      : <ResourceState empty emptyMessage="No compatible HQNN report is available." />)}
    {topic === "Noise" && (data.noise ? <>
      <Card>
        <h2>Paired shot and noise sensitivity</h2>
        <p>Seed {data.noise.seed} · {count.format(data.noise.paired_rows)} paired routed transactions · ideal recall {percent.format(data.noise.ideal_recall)}</p>
        <Table label="Paired shot measurements" headers={["Depolarization", "Shots", "Kernel RMSE", "Fraud recall", "Mean review flips"]}
          rows={data.noise.scenarios.map(row => [percent.format(row.depolarization), count.format(row.shots),
            row.kernel_rmse.toFixed(4), percent.format(row.recall), row.mean_review_flips.toFixed(1)])} />
        <p className="muted run-guidance">Recall uses the full ULB test split. The shot model simulates the overlap measurement on each routed record.</p>
      </Card>
      <BarChart title="Kernel error from finite shots" description="Mean error across three simulator seeds with depolarization set to zero."
        data={data.noise.scenarios.filter(row => row.depolarization === 0).map(row => ({ label: count.format(row.shots), value: row.kernel_rmse }))} />
    </> : <ResourceState empty emptyMessage="This run has no recorded noise or shot-sensitivity results." />)}
  </>;
}

function Table({ label, headers, rows }: { label: string; headers: string[]; rows: ReactNode[][] }) {
  return <div className="table-scroll" role="region" tabIndex={0} aria-label={label}>
    <DataTable headers={headers} rows={rows} />
  </div>;
}
