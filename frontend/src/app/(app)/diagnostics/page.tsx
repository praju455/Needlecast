"use client";

import { useState } from "react";
import { BarChart, DataTable, HeatmapChart } from "@/components/charts/charts";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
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
    <Card>
      <CardTitle className="mb-3">Circuit register</CardTitle>
      <TableScroll label="Sample circuit register">
        <DataTable
          headers={["Circuit", "Width", "Depth", "Gates", "Transpiled depth"]}
          rows={circuits.map((c) => [c.name, c.width, c.depth, c.gates, c.transpiled_depth])}
        />
      </TableScroll>
      <div className="grid-cards mt-4">
        {circuits.map((c) => (
          <div key={c.name} className="border border-rule bg-elevated p-3 rounded-xs">
            <div className="font-mono text-xs text-muted mb-2">{c.name}</div>
            <object
              type="image/svg+xml"
              data={c.svg_url}
              aria-label={`${c.name} placeholder circuit`}
              width="100%"
              height="140"
              className="bg-white/95 rounded-xs p-1"
            >
              <a href={c.svg_url}>View {c.name}</a>
            </object>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Kernel() {
  const { data, error, isLoading } = useArtifact("/api/diagnostics/kernel");
  if (!data) return <ResourceState loading={isLoading} error={error} empty />;
  return (
    <>
      <HeatmapChart matrix={data.data.matrix} />
      <BarChart
        title="Kernel concentration"
        description="Illustrative off-diagonal variance by qubit width."
        data={data.data.concentration}
      />
      <Card className="font-mono text-xs">
        Variance <strong className="text-ink">{data.data.variance.toFixed(4)}</strong> · Alignment{" "}
        <strong className="text-accent">{data.data.alignment.toFixed(4)}</strong>
      </Card>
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
  return mode === "live" ? <PublishedPage section="diagnostics" /> : <SamplePage />;
}

function SamplePage() {
  const [tab, choose] = useState<(typeof topics)[number]>("Circuits");
  const sections = { Circuits, Kernel, HQNN: Hqnn, Noise };
  const Details = sections[tab];
  return (
    <>
      <PageIntro
        eyebrow="06 · Quantum diagnostics"
        title="Diagnostics"
        description="Inspect circuit structure, kernel similarities, gradients, and shot sensitivity."
      />
      <fieldset className="section-card actions">
        <legend className="nc-eyebrow text-muted px-1">Diagnostic view</legend>
        {topics.map((topic) => (
          <label
            className="inline-flex flex-row items-center gap-2 rounded-xs border border-rule bg-elevated px-3 py-1.5 text-xs font-mono cursor-pointer"
            key={topic}
          >
            <input
              type="radio"
              name="topic"
              value={topic}
              checked={topic === tab}
              onChange={() => choose(topic)}
            />
            {topic}
          </label>
        ))}
      </fieldset>
      <Details />
    </>
  );
}
