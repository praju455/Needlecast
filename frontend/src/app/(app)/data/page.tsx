"use client";

import { useState } from "react";

import { BarChart, DataTable } from "@/components/charts/charts";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { KpiStrip, SplitTimeline } from "@/components/dashboard/primitives";
import { PublishedPage } from "@/components/run/published";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import { useArtifact } from "@/hooks/use-artifact";
import { count, percent, smallPercent } from "@/lib/format";

export default function DataPage() {
  const { mode } = useEvidenceSource();
  return mode === "live" ? <PublishedPage section="data" /> : <SamplePage />;
}

function SamplePage() {
  const { data, error, isLoading } = useArtifact("/api/datasets");
  const [selection, select] = useState("");
  const datasets = data?.data.datasets ?? [];
  const dataset = datasets.find((item) => item.id === selection) ?? datasets[0];

  const totalRows = dataset?.splits.reduce((acc, row) => acc + row.rows, 0) ?? 0;
  const totalFraud = dataset?.splits.reduce((acc, row) => acc + row.fraud, 0) ?? 0;
  const testSplit = dataset?.splits.find((row) => row.window === "Test");

  return (
    <>
      <PageIntro
        eyebrow="02 · Dataset splits"
        title="Datasets"
        description="Inspect sample class balance across chronological train, validation, and test partitions."
      />
      {!dataset ? (
        <ResourceState loading={isLoading} error={error} empty />
      ) : (
        <>
          <KpiStrip
            columns={4}
            items={[
              {
                label: "Sample rows",
                value: count.format(totalRows),
                hint: `${dataset.splits.length} chronological windows`,
              },
              {
                label: "Sample fraud cases",
                value: count.format(totalFraud),
                hint: "Positive target class in stub extract",
              },
              {
                label: "Sample imbalance",
                value: totalRows > 0 ? smallPercent.format(totalFraud / totalRows) : "—",
                accent: true,
                hint: "All-clear accuracy ignores rare fraud",
              },
              {
                label: "Sample test split",
                value: testSplit ? count.format(testSplit.rows) : "—",
                hint: testSplit ? `${count.format(testSplit.fraud)} test frauds` : undefined,
              },
            ]}
          />

          <SplitTimeline
            splits={dataset.splits.map((row) => ({
              window: row.window,
              rows: row.rows,
              fraud: row.fraud,
            }))}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
                <div>
                  <CardTitle>Split table</CardTitle>
                  <p className="muted text-xs mt-1 mb-0">{dataset.source}</p>
                </div>
                <label className="max-w-xs">
                  Dataset
                  <select value={dataset.id} onChange={(event) => select(event.target.value)}>
                    {datasets.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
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
            <div className="lg:col-span-5">
              <BarChart
                title="Fraud by split"
                description="Illustrative positive class counts."
                data={dataset.splits.map((row) => ({ label: row.window, value: row.fraud }))}
              />
            </div>
          </div>
        </>
      )}
    </>
  );
}
