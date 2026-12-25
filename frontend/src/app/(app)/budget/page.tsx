"use client";

import { DatasetSwitch, useEvidenceSource } from "@/components/common/evidence-source";
import { PageIntro } from "@/components/common/page-intro";
import { Simulator } from "@/components/run/budget-simulator";
import { DatasetComparison } from "@/components/run/dataset-comparison";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { benchmarks } from "@/lib/benchmarks";

export default function BudgetPage() {
  const { dataset } = useEvidenceSource();
  const { label, curves } = benchmarks[dataset];
  return (
    <>
      <PageIntro
        eyebrow="09 · Analyst desk"
        title="Review budget simulator"
        description="Choose how many transactions your team can review. See how many frauds XGBoost and the hybrid would each have caught."
        aside={<DatasetSwitch />}
      />
      {curves ? (
        <Simulator key={dataset} curves={curves} />
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone="warn">Training pending</Badge>
            <p className="m-0 text-sm text-muted">The {label} simulator opens once held-out results are added.</p>
          </div>
        </Card>
      )}
      <DatasetComparison />
    </>
  );
}
