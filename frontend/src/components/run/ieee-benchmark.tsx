import { PageIntro } from "@/components/common/page-intro";
import { DatasetComparison } from "@/components/run/dataset-comparison";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { benchmarks } from "@/lib/benchmarks";

export function IeeeBenchmark() {
  const ready = benchmarks.ieee.curves !== null;
  return (
    <>
      <PageIntro
        eyebrow="Second benchmark"
        title="IEEE-CIS fraud detection"
        description="Repeats the XGBoost and hybrid comparison on a separate dataset to see whether the ULB findings hold up."
        aside={<Badge tone={ready ? "live" : "warn"}>{ready ? "Results available" : "Training pending"}</Badge>}
      />
      {!ready && (
        <Card>
          <CardTitle className="mb-2">Results are not available yet</CardTitle>
          <p className="text-sm text-muted m-0 max-w-2xl">
            Fresh models will be trained on IEEE-CIS because its transaction and identity fields differ from ULB. This page
            fills in once held-out results are added. No estimates are shown until then.
          </p>
        </Card>
      )}
      <DatasetComparison />
      {ready && <div className="actions"><ButtonLink href="/budget" size="sm">Open the review budget simulator</ButtonLink></div>}
    </>
  );
}
