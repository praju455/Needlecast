"use client";

import { BarChart, DataTable } from "@/components/charts/charts";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { KpiStrip } from "@/components/dashboard/primitives";
import { PublishedPage } from "@/components/run/published";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import { useArtifact } from "@/hooks/use-artifact";
import { percent } from "@/lib/format";

export default function ReductionPage() {
  const { mode } = useEvidenceSource();
  return mode === "live" ? <PublishedPage section="reduction" /> : <SamplePage />;
}

function SamplePage() {
  const { data, error, isLoading } = useArtifact("/api/pipeline/reduction");
  const model = data?.data;
  const cumulative =
    model?.explained_variance.reduce((acc, value) => acc + value, 0) ?? 0;
  const ratio =
    model && model.output_dimensions > 0
      ? (model.input_dimensions / model.output_dimensions).toFixed(1)
      : "—";

  return (
    <>
      <PageIntro
        eyebrow="03 · Projection"
        title="Feature reduction"
        description="Inspect how full transaction features are compressed into ordered rotation angles for the 8-qubit QSVM circuit."
      />
      {!model ? (
        <ResourceState error={error} loading={isLoading} empty />
      ) : (
        <>
          <KpiStrip
            columns={4}
            items={[
              {
                label: "Input features",
                value: model.input_dimensions,
                hint: "Full feature vector scored by XGBoost",
              },
              {
                label: "Circuit qubits",
                value: model.output_dimensions,
                accent: true,
                hint: "One Y-rotation wire per component",
              },
              {
                label: "Compression ratio",
                value: `${ratio}×`,
                hint: `${model.reducer} fitted on train split only`,
              },
              {
                label: "Retained variance",
                value: percent.format(cumulative),
                hint: "Sum across reduced circuit dimensions",
              },
            ]}
          />

          <Card>
            <div className="grid grid-cols-1 gap-px border border-rule bg-rule md:grid-cols-3">
              <div className="bg-elevated p-4">
                <div className="nc-eyebrow text-muted">Stage 1 · Input space</div>
                <div className="mt-1 font-mono text-lg font-medium text-ink">
                  {model.input_dimensions} dimensions
                </div>
                <p className="mt-1 mb-0 text-xs text-muted">
                  Standardized predictors passed cleanly to the classical Stage 1 screen.
                </p>
              </div>
              <div className="bg-elevated p-4">
                <div className="nc-eyebrow text-accent">Stage 2 · Projection</div>
                <div className="mt-1 font-mono text-lg font-medium text-ink">{model.reducer}</div>
                <p className="mt-1 mb-0 text-xs text-muted">
                  Orthogonal projection fitted without inspecting validation or test folds.
                </p>
              </div>
              <div className="bg-elevated p-4">
                <div className="nc-eyebrow text-ok">Stage 3 · Qubit map</div>
                <div className="mt-1 font-mono text-lg font-medium text-ink">
                  {model.output_dimensions} angles ∈ [0, π]
                </div>
                <p className="mt-1 mb-0 text-xs text-muted">
                  Bounded rotation inputs mapped onto ordered circuit wires q0…q{model.output_dimensions - 1}.
                </p>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardTitle className="mb-2">{model.reducer}</CardTitle>
              <p className="text-sm text-muted mb-3">
                {model.input_dimensions} input features → {model.output_dimensions} ordered angles
              </p>
              <TableScroll label="Projected circuit features">
                <DataTable
                  headers={["Feature", "Qubit", "Explained variance"]}
                  rows={model.features.map((item, i) => [
                    item,
                    `q${i}`,
                    model.explained_variance[i] !== undefined
                      ? percent.format(model.explained_variance[i])
                      : "—",
                  ])}
                />
              </TableScroll>
            </Card>
            <div className="lg:col-span-6">
              <BarChart
                title="Explained variance"
                description="Illustrative share of input variance by component."
                data={model.explained_variance.map((value, i) => ({
                  label: model.features[i] ?? String(i + 1),
                  value,
                }))}
              />
            </div>
          </div>
        </>
      )}
    </>
  );
}
