"use client";

import { BarChart, DataTable } from "@/components/charts/charts";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { PublishedPage } from "@/components/run/published";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import { useArtifact } from "@/hooks/use-artifact";

export default function ReductionPage() {
  const { mode } = useEvidenceSource();
  return mode === "live" ? <PublishedPage section="reduction" /> : <SamplePage />;
}

function SamplePage() {
  const { data, error, isLoading } = useArtifact("/api/pipeline/reduction");
  const model = data?.data;
  return (
    <>
      <PageIntro
        eyebrow="03 · Projection"
        title="Feature reduction"
        description="Inspect the feature schema and the projected circuit inputs."
      />
      {!model ? (
        <ResourceState error={error} loading={isLoading} empty />
      ) : (
        <>
          <Card>
            <CardTitle className="mb-2">{model.reducer}</CardTitle>
            <p className="text-sm text-muted mb-3">
              {model.input_dimensions} input features → {model.output_dimensions} ordered angles
            </p>
            <TableScroll label="Projected circuit features">
              <DataTable
                headers={["Feature", "Qubit"]}
                rows={model.features.map((item, i) => [item, i])}
              />
            </TableScroll>
          </Card>
          <BarChart
            title="Explained variance"
            description="Illustrative share of input variance by component."
            data={model.explained_variance.map((value, i) => ({
              label: model.features[i] ?? String(i + 1),
              value,
            }))}
          />
        </>
      )}
    </>
  );
}
