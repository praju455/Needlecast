"use client";

import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { KpiStrip, PipelineFlow } from "@/components/dashboard/primitives";
import { PublishedPage } from "@/components/run/published";
import { ModelBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { useArtifact } from "@/hooks/use-artifact";
import { count, inr, percent, smallPercent } from "@/lib/format";

export default function OverviewPage() {
  const { mode } = useEvidenceSource();
  return mode === "live" ? <PublishedPage section="overview" /> : <SamplePage />;
}

function SamplePage() {
  const datasets = useArtifact("/api/datasets");
  const reduction = useArtifact("/api/pipeline/reduction");
  const comparison = useArtifact("/api/models/comparison");
  const circuits = useArtifact("/api/diagnostics/circuits");

  const dataset = datasets.data?.data.datasets[0];
  const rows = dataset?.splits;
  const test = rows?.find((row) => row.window === "Test");
  const metric = comparison.data?.data.metrics.find((item) => item.model === "Cascade");
  const classical = comparison.data?.data.metrics.find((item) => item.model === "XGBoost");
  const cascadeCost = comparison.data?.data.costs.find((item) => item.policy.includes("Cascade"));
  const red = reduction.data?.data;

  const totalRows = rows?.reduce((acc, item) => acc + item.rows, 0);
  const ratio = test && test.fraud > 0 ? Math.round(test.rows / test.fraud) : null;

  return (
    <>
      <PageIntro
        eyebrow="01 · Workspace overview"
        title="Fraud detection workspace"
        description="Inspect the two-stage classical-quantum cascade end to end: chronological splits, PCA qubit projection, selective band gating, and analyst review cost."
        aside={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/scoring" variant="primary" size="sm" ticks>
              Score a transaction →
            </ButtonLink>
          </div>
        }
      />

      <ResourceState
        loading={datasets.isLoading || comparison.isLoading}
        error={datasets.error ?? comparison.error}
        empty={!test && !metric}
      />

      {(test || metric) && (
        <KpiStrip
          columns={4}
          items={[
            {
              label: "Sample test transactions",
              value: test ? count.format(test.rows) : "—",
              hint: test ? `${count.format(test.fraud)} fraud cases in sample test window` : undefined,
            },
            {
              label: "Sample fraud prevalence",
              value: test ? smallPercent.format(test.fraud / test.rows) : "—",
              hint: ratio ? `Roughly 1 fraud per ${count.format(ratio)} transactions` : undefined,
            },
            {
              label: "Illustrative cascade average precision",
              value: metric ? percent.format(metric.pr_auc) : "—",
              accent: true,
              hint: classical
                ? `XGBoost sample baseline: ${percent.format(classical.pr_auc)}`
                : "Illustrative ranking score",
            },
            {
              label: "Illustrative review cost",
              value: cascadeCost ? inr.format(cascadeCost.expected_cost_inr) : "—",
              hint: metric ? `Sample recall ${percent.format(metric.recall_at_fixed_fpr)} at fixed FPR` : undefined,
            },
          ]}
        />
      )}

      <PipelineFlow
        steps={[
          {
            code: "01 · INTAKE",
            title: "Chronological splits",
            summary: "Time-ordered partitions keep training, validation, and held-out windows separate.",
            metricLabel: "Splits",
            metricValue: rows ? `${rows.length} windows · ${count.format(totalRows ?? 0)}` : "3 windows",
            href: "/data",
            tag: "Inspect →",
          },
          {
            code: "02 · PCA",
            title: "PCA circuit projection",
            summary: "PCA fitted on training data projects transaction vectors into ordered qubit angles.",
            metricLabel: "Dimensions",
            metricValue: red ? `${red.input_dimensions} → ${red.output_dimensions} qubits` : "29 → 8",
            href: "/reduction",
            tag: "Inspect →",
          },
          {
            code: "03 · SCREEN",
            title: "XGBoost screening",
            summary: "Every transaction receives a fast calibrated fraud score and Clear/Review check.",
            metricLabel: "Baseline AP",
            metricValue: classical ? classical.pr_auc.toFixed(3) : "—",
            href: "/comparison",
            tag: "Inspect →",
          },
          {
            code: "04 · BAND GATE",
            title: "Uncertain band routing",
            summary: "Clear low-risk and extreme high-risk charges exit immediately; borderline cases route.",
            metricLabel: "Routes",
            metricValue: "3 outcomes",
            href: "/scoring",
            tag: "Inspect →",
            active: true,
          },
          {
            code: "05 · QSVM",
            title: "QSVM simulator & policy",
            summary: "Kernel similarity re-scores routed cases on an exact simulator with timeout fallback.",
            metricLabel: "Circuits",
            metricValue: circuits.data ? `${circuits.data.data.circuits.length} maps` : "Angle QSVM",
            href: "/diagnostics",
            tag: "Inspect →",
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <CardTitle>Scoring pipeline</CardTitle>
              <div className="flex flex-wrap gap-1.5">
                <ModelBadge family="classical" />
                <ModelBadge family="quantum" />
                <ModelBadge family="cascade" />
              </div>
            </div>
            <p className="text-sm text-muted leading-relaxed m-0">
              The classical model screens all transactions. An uncertainty band routes eligible
              borderline cases to a bounded quantum second opinion running on a classical statevector
              simulator. The scoring trace records the exact route (`classical_only`,
              `quantum_rescored`, or `classical_fallback`), stage latencies, and review recommendation.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-px border border-rule bg-rule sm:grid-cols-3">
            <div className="bg-elevated p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                Route 1
              </div>
              <div className="mt-1 font-mono text-xs font-medium text-ink">classical_only</div>
              <p className="mt-1 mb-0 text-[11.5px] text-muted">
                Outside validation band; QSVM stage is skipped.
              </p>
            </div>
            <div className="bg-elevated p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
                Route 2
              </div>
              <div className="mt-1 font-mono text-xs font-medium text-ink">quantum_rescored</div>
              <p className="mt-1 mb-0 text-[11.5px] text-muted">
                Inside band; 8-qubit QSVM supplies a second score.
              </p>
            </div>
            <div className="bg-elevated p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-warn">
                Route 3
              </div>
              <div className="mt-1 font-mono text-xs font-medium text-ink">classical_fallback</div>
              <p className="mt-1 mb-0 text-[11.5px] text-muted">
                Timeout or unavailable; classical threshold decides cleanly.
              </p>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-5 space-y-3.5">
          <div>
            <span className="nc-eyebrow text-muted">Research discipline</span>
            <h2 className="mt-1 font-sans text-[15px] font-medium text-ink">
              How to interpret this benchmark
            </h2>
          </div>
          <ul className="m-0 list-none space-y-3 p-0 text-[13px] text-muted">
            <li className="border-l-2 border-accent pl-3">
              <strong className="block text-ink font-medium">Measured honesty over hype</strong>
              Sample mode above uses stub artifacts; switch Data source to Published runs whenever
              the API serves frozen ULB artifacts to inspect real held-out performance.
            </li>
            <li className="border-l-2 border-rule-strong pl-3">
              <strong className="block text-ink font-medium">Zero look-ahead leakage</strong>
              PCA bounds, calibrators, and routing thresholds are fitted strictly on training/validation
              windows prior to single-pass test evaluation.
            </li>
            <li className="border-l-2 border-rule-strong pl-3">
              <strong className="block text-ink font-medium">Full auditability</strong>
              Every chart has a keyboard-accessible data table fallback, and every scoring decision
              exposes TreeSHAP drivers or nearest support similarity.
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
