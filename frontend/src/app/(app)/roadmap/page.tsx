import { PageIntro } from "@/components/common/page-intro";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

const milestones = [
  ["M00", "Foundation and scaffold"],
  ["M01", "Data layer"],
  ["M02", "Classical baselines and metrics"],
  ["M03", "Feature reduction"],
  ["M04", "QSVM core"],
  ["M05", "Quantum diagnostics"],
  ["M06", "Hybrid quantum neural network"],
  ["M07", "Cascade and cost policy"],
  ["M08", "Serving"],
  ["M09", "Dashboard completion"],
  ["M10", "Robustness and scale"],
  ["M11", "Hardening and release"],
] as const;

export default function RoadmapPage() {
  return (
    <>
      <PageIntro
        eyebrow="07 · Delivery milestones"
        title="Development roadmap"
        description="From the placeholder scaffold through validated serving and release."
      />
      <Card>
        <ol className="trace m-0">
          {milestones.map(([id, name]) => {
            const status =
              id === "M00" ? "Scaffolded" : id === "M11" ? "Release candidate" : "Complete";
            const tone = id === "M00" ? "info" : id === "M11" ? "accent" : "ok";
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="font-sans text-sm font-bold tracking-[-0.025em] text-ink">
                    {id} · {name}
                  </strong>
                </div>
                <Badge tone={tone}>{status}</Badge>
              </li>
            );
          })}
        </ol>
      </Card>
    </>
  );
}
