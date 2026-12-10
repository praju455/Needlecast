"use client";

import { useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { ResourceState } from "@/components/common/resource-state";
import { PublishedPage } from "@/components/run/published";
import { ModelBadge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { useArtifact } from "@/hooks/use-artifact";
import { count, percent } from "@/lib/format";

export default function OverviewPage() {
  const { mode } = useEvidenceSource();
  return mode === "live" ? <PublishedPage section="overview" /> : <SamplePage />;
}

function SamplePage() {
  const datasets = useArtifact("/api/datasets");
  const comparison = useArtifact("/api/models/comparison");
  const rows = datasets.data?.data.datasets[0]?.splits;
  const test = rows?.find((row) => row.window === "Test");
  const metric = comparison.data?.data.metrics.find((item) => item.model === "Cascade");
  return (
    <>
      <PageIntro
        eyebrow="01 · Workspace overview"
        title="Fraud detection workspace"
        description="Compare classical and hybrid scoring at a defined review budget."
      />
      <ResourceState
        loading={datasets.isLoading || comparison.isLoading}
        error={datasets.error ?? comparison.error}
        empty={!test && !metric}
      />
      {(test || metric) && (
        <div className="grid-cards">
          {test && (
            <Card className="metric">
              <span className="nc-eyebrow text-muted">Sample test transactions</span>
              <strong>{count.format(test.rows)}</strong>
            </Card>
          )}
          {test && (
            <Card className="metric">
              <span className="nc-eyebrow text-muted">Sample fraud prevalence</span>
              <strong>{percent.format(test.fraud / test.rows)}</strong>
            </Card>
          )}
          {metric && (
            <Card className="metric">
              <span className="nc-eyebrow text-muted">Illustrative cascade average precision</span>
              <strong className="text-accent">{percent.format(metric.pr_auc)}</strong>
            </Card>
          )}
        </div>
      )}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <CardTitle>Scoring pipeline</CardTitle>
          <div className="flex flex-wrap gap-1.5">
            <ModelBadge family="classical" />
            <ModelBadge family="quantum" />
            <ModelBadge family="cascade" />
          </div>
        </div>
        <p className="text-sm text-muted m-0">
          The classical model screens all transactions. An uncertainty band routes eligible cases
          to a bounded second opinion. The scoring trace records the route and review decision.
        </p>
      </Card>
    </>
  );
}
