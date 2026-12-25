"use client";

import { useState } from "react";
import { DataTable, LineBandChart, PolicyMetricChart, PRCurveChart } from "@/components/charts/charts";
import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { KpiStrip } from "@/components/dashboard/primitives";
import { DatasetComparison } from "@/components/run/dataset-comparison";
import { PublishedPage } from "@/components/run/published";
import { ModelBadge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { TableScroll } from "@/components/ui/table";
import { useArtifact } from "@/hooks/use-artifact";
import { inr, percent } from "@/lib/format";

const fields = [
  ["pr_auc", "Average precision"],
  ["recall_at_fixed_fpr", "Recall at fixed FPR"],
  ["f1", "F1"],
  ["mcc", "MCC"],
] as const;

export default function ComparisonPage() {
  const { mode } = useEvidenceSource();
  return (
    <>
      {mode === "live" ? <PublishedPage section="comparison" /> : <SamplePage />}
      <DatasetComparison />
    </>
  );
}

function SamplePage() {
  const { data, error, isLoading } = useArtifact("/api/models/comparison");
  const ablations = useArtifact("/api/models/ablations");
  const [sort, setSort] = useState<(typeof fields)[number][0]>("pr_auc");
  const model = data?.data;
  if (!model) {
    return (
      <>
        <PageIntro
          eyebrow="05 · Benchmark"
          title="Model comparison"
          description="Review illustrative benchmark results."
        />
        <ResourceState loading={isLoading} error={error} empty />
      </>
    );
  }
  const rows = [...model.metrics].sort((a, b) => b[sort] - a[sort]);
  const baseline = model.costs.find((item) => item.policy === "Classical")?.expected_cost_inr;
  const cascadeCost = model.costs.find((item) => item.policy.includes("Cascade"))?.expected_cost_inr;
  const classical = model.metrics.find((row) => row.model === "XGBoost");
  const hybrid = model.metrics.find((row) => row.model === "Cascade");

  return (
    <>
      <PageIntro
        eyebrow="05 · Benchmark"
        title="Model comparison"
        description="Explore matched classical, quantum, and cascade metrics alongside operating curves and expected review cost."
      />

      {classical && hybrid && (
        <KpiStrip
          columns={4}
          items={[
            {
              label: "XGBoost sample AP",
              value: classical.pr_auc.toFixed(3),
              hint: `Recall ${percent.format(classical.recall_at_fixed_fpr)} at fixed FPR`,
            },
            {
              label: "Cascade sample AP",
              value: hybrid.pr_auc.toFixed(3),
              accent: true,
              hint: `Recall ${percent.format(hybrid.recall_at_fixed_fpr)} at fixed FPR`,
            },
            {
              label: "Sample classical cost",
              value: baseline !== undefined ? inr.format(baseline) : "—",
              hint: "Illustrative analyst review scenario",
            },
            {
              label: "Sample cascade cost",
              value: cascadeCost !== undefined ? inr.format(cascadeCost) : "—",
              hint:
                baseline !== undefined && cascadeCost !== undefined
                  ? `Delta vs classical: ${inr.format(baseline - cascadeCost)}`
                  : undefined,
            },
          ]}
        />
      )}

      {classical && hybrid && (
        <section aria-labelledby="sample-classical-hybrid-comparison">
          <CardTitle id="sample-classical-hybrid-comparison" className="mb-3">
            Classical vs. hybrid QSVM
          </CardTitle>
          <div className="grid-cards">
            <PolicyMetricChart
              title="Average precision"
              description="Illustrative ranking scores."
              classical={classical.pr_auc}
              hybrid={hybrid.pr_auc}
              maximum={1}
              formatValue={(value) => value.toFixed(3)}
            />
            <PolicyMetricChart
              title="Recall at fixed FPR"
              description="Illustrative fraud recall at a fixed false-positive rate."
              classical={classical.recall_at_fixed_fpr}
              hybrid={hybrid.recall_at_fixed_fpr}
              maximum={1}
              formatValue={percent.format}
              formatAxis={percent.format}
            />
          </div>
        </section>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <CardTitle>Benchmark metrics</CardTitle>
          <div className="flex flex-wrap gap-1.5">
            <ModelBadge family="classical" />
            <ModelBadge family="quantum" />
            <ModelBadge family="hqnn" />
            <ModelBadge family="cascade" />
          </div>
        </div>
        <label className="mb-3 max-w-xs">
          Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
            {fields.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <TableScroll label="Illustrative benchmark metrics">
          <DataTable
            headers={["Model", ...fields.map(([, l]) => l)]}
            rows={rows.map((row) => [row.model, ...fields.map(([k]) => row[k].toFixed(3))])}
          />
        </TableScroll>
      </Card>

      <div className="grid-cards">
        <PRCurveChart points={model.pr_curve} />
        <LineBandChart
          title="ROC curve"
          description="Illustrative distinction across operating points."
          points={model.roc_curve}
          xLabel="False-positive rate"
          yLabel="Recall"
        />
      </div>

      <LineBandChart
        title="Recall vs quantum load"
        description="Routing tradeoff implied by the sample curves."
        points={model.routing}
        xLabel="Routed share"
        yLabel="Recall"
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle className="mb-3">Cost comparison</CardTitle>
          <TableScroll label="Illustrative cost comparison">
            <DataTable
              headers={["Policy", "Expected cost", "Savings vs classical"]}
              rows={model.costs.map((c) => [
                c.policy,
                inr.format(c.expected_cost_inr),
                baseline === undefined ? "—" : inr.format(baseline - c.expected_cost_inr),
              ])}
            />
          </TableScroll>
        </Card>
        <Card>
          <CardTitle className="mb-3">Matched ablations</CardTitle>
          {ablations.data ? (
            <TableScroll label="Matched ablations">
              <DataTable
                headers={["Policy", "AP change", "Routed"]}
                rows={ablations.data.data.rows.map((row) => [
                  row.policy,
                  row.pr_auc_delta.toFixed(3),
                  percent.format(row.routed_share),
                ])}
              />
            </TableScroll>
          ) : (
            <ResourceState loading={ablations.isLoading} error={ablations.error} empty />
          )}
        </Card>
      </div>
    </>
  );
}
