"use client";

import { useState } from "react";
import { BarChart, DataTable, HeatmapChart } from "@/components/charts/charts";
import { CircuitLegend, circuitMapLabel } from "@/components/charts/circuit-legend";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { KpiStrip } from "@/components/dashboard/primitives";
import { PublishedPage } from "@/components/run/published";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import { useArtifact } from "@/hooks/use-artifact";
import { percent } from "@/lib/format";

const topics = ["Circuits", "Kernel", "HQNN", "Noise"] as const;

function Circuits() {
  const { data, error, isLoading } = useArtifact("/api/diagnostics/circuits");
  const circuits = data?.data.circuits;
  if (!circuits?.length) return <ResourceState loading={isLoading} error={error} empty />;
  return (
    <>
      <KpiStrip
        columns={3}
        items={[
          {
            label: "Registered feature maps",
            value: circuits.length,
            hint: "Candidate quantum encodings",
          },
          {
            label: "Max circuit width",
            value: `${Math.max(...circuits.map((c) => c.width))} qubits`,
            accent: true,
            hint: "Aligned to reduced PCA dimensions",
          },
          {
            label: "Max transpiled depth",
            value: Math.max(...circuits.map((c) => c.transpiled_depth)),
            hint: "Shallow depth limits decoherence exposure",
          },
        ]}
      />
      <Card>
        <CardTitle className="mb-3">Circuit register</CardTitle>
        <TableScroll label="Sample circuit register">
          <DataTable
            headers={["Circuit", "Qubits", "Raw depth", "Gates", "Transpiled depth"]}
            rows={circuits.map((c) => [circuitMapLabel(c.name), c.width, c.depth, c.gates, c.transpiled_depth])}
          />
        </TableScroll>
        <div className="mt-3">
          <CircuitLegend names={circuits.map((c) => c.name)} />
        </div>
        <div className="grid-cards mt-4">
          {circuits.map((c) => (
            <div key={c.name} className="border border-rule bg-elevated p-3">
              <div className="font-mono text-xs text-muted mb-2">{c.name}</div>
              <object
                type="image/svg+xml"
                data={c.svg_url}
                aria-label={`${c.name} placeholder circuit`}
                width="100%"
                height="140"
                className="bg-white/95 p-1"
              >
                <a href={c.svg_url}>View {c.name}</a>
              </object>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

function Kernel() {
  const { data, error, isLoading } = useArtifact("/api/diagnostics/kernel");
  if (!data) return <ResourceState loading={isLoading} error={error} empty />;
  return (
    <>
      <KpiStrip
        columns={3}
        items={[
          {
            label: "Centered label alignment",
            value: data.data.alignment.toFixed(4),
            accent: true,
            hint: "Agreement between kernel matrix and genuine/fraud labels",
          },
          {
            label: "Off-diagonal variance",
            value: data.data.variance.toFixed(4),
            hint: "Measures kernel spread against exponential concentration",
          },
          {
            label: "Matrix dimensions",
            value: `${data.data.matrix.length} × ${data.data.matrix.length}`,
            hint: "Balanced validation pair sample",
          },
        ]}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <HeatmapChart matrix={data.data.matrix} classes={data.data.classes} />
        </div>
        <div className="lg:col-span-5 space-y-4">
          <BarChart
            title="Kernel concentration"
            description="Illustrative spread of similarity scores between different transactions, by qubit count. A smaller variance means the scores are closer together."
            data={data.data.concentration}
          />
          <Card>
            <CardTitle>
              Centered label alignment{" "}
              <strong className="text-accent">{data.data.alignment.toFixed(4)}</strong>
            </CardTitle>
            <p className="mt-1 mb-0 text-sm text-muted">
              A higher value means the similarity pattern more closely agrees with the genuine and
              fraud labels. The sample variance is {data.data.variance.toFixed(4)}.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

function Hqnn() {
  const { data, error, isLoading } = useArtifact("/api/diagnostics/hqnn");
  if (!data) return <ResourceState loading={isLoading} error={error} empty />;
  return (
    <BarChart
      title="Gradient variance"
      description="Sample variance by trainable circuit layer."
      data={data.data.gradient_variance}
    />
  );
}

function Noise() {
  const { data, error, isLoading } = useArtifact("/api/diagnostics/noise");
  if (!data) return <ResourceState loading={isLoading} error={error} empty />;
  return (
    <BarChart
      title="Recall by shot count"
      description={`Illustrative ideal recall is ${percent.format(data.data.ideal_recall)}.`}
      data={data.data.shot_recall}
    />
  );
}

export default function DiagnosticsPage() {
  const { mode } = useEvidenceSource();
  const [topic, setTopic] = useState<(typeof topics)[number]>("Circuits");
  if (mode === "live") return <PublishedPage section="diagnostics" />;
  return (
    <>
      <PageIntro
        eyebrow="06 · Quantum diagnostics"
        title="Diagnostics"
        description="Inspect simulator measurements for feature-map depth, kernel concentration, HQNN gradients, and finite-shot noise."
      />
      <fieldset className="section-card bg-surface flex flex-wrap gap-2 items-center">
        <legend className="nc-eyebrow text-muted px-1">Diagnostic view</legend>
        {topics.map((item) => (
          <label
            className="inline-flex flex-row items-center gap-2 border border-rule bg-elevated px-3 py-1.5 text-xs font-mono cursor-pointer hover:border-rule-strong has-[:checked]:border-accent has-[:checked]:bg-wash has-[:checked]:text-accent"
            key={item}
          >
            <input
              type="radio"
              name="diagnostic"
              value={item}
              checked={topic === item}
              onChange={() => setTopic(item)}
            />
            {item}
          </label>
        ))}
      </fieldset>
      {topic === "Circuits" && <Circuits />}
      {topic === "Kernel" && <Kernel />}
      {topic === "HQNN" && <Hqnn />}
      {topic === "Noise" && <Noise />}
    </>
  );
}
