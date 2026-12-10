"use client";

import { useState } from "react";

import { BarChart, DataTable } from "@/components/charts/charts";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { PublishedPage } from "@/components/run/published";
import { Card } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import { useArtifact } from "@/hooks/use-artifact";
import { count, percent } from "@/lib/format";

export default function DataPage() {
  const { mode } = useEvidenceSource();
  return mode === "live" ? <PublishedPage section="data" /> : <SamplePage />;
}

function SamplePage() {
  const { data, error, isLoading } = useArtifact("/api/datasets");
  const [selection, select] = useState("");
  const datasets = data?.data.datasets ?? [];
  const dataset = datasets.find((item) => item.id === selection) ?? datasets[0];
  return (
    <>
      <PageIntro
        eyebrow="02 · Dataset splits"
        title="Datasets"
        description="Inspect sample class balance across chronological splits."
      />
      {!dataset ? (
        <ResourceState loading={isLoading} error={error} empty />
      ) : (
        <>
          <Card>
            <label className="max-w-xs mb-3">
              Dataset
              <select value={dataset.id} onChange={(event) => select(event.target.value)}>
                {datasets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted text-xs mb-3">{dataset.source}</p>
            <TableScroll label="Dataset splits">
              <DataTable
                headers={["Window", "Rows", "Fraud", "Prevalence"]}
                rows={dataset.splits.map((r) => [
                  r.window,
                  count.format(r.rows),
                  r.fraud,
                  percent.format(r.fraud / r.rows),
                ])}
              />
            </TableScroll>
          </Card>
          <BarChart
            title="Fraud by split"
            description="Illustrative positive class counts."
            data={dataset.splits.map((row) => ({ label: row.window, value: row.fraud }))}
          />
        </>
      )}
    </>
  );
}
