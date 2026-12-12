import { PageIntro } from "@/components/common/page-intro";
import { KpiStrip } from "@/components/dashboard/primitives";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

const phases = [
  {
    phase: "Phase I · Foundation & Data",
    items: [
      { id: "M00", name: "Foundation and scaffold", detail: "Repository layout, API client contract, and stub evidence endpoints.", status: "Scaffolded", tone: "info" as const },
      { id: "M01", name: "Data layer", detail: "Chronological ULB partitions with SHA-256 dataset and split manifests.", status: "Complete", tone: "ok" as const },
      { id: "M02", name: "Classical baselines and metrics", detail: "Full-stream XGBoost, logistic baseline, PR-AUC, and fixed-FPR recall.", status: "Complete", tone: "ok" as const },
    ],
  },
  {
    phase: "Phase II · Quantum Encodings & Models",
    items: [
      { id: "M03", name: "Feature reduction", detail: "Train-fold fitted PCA projection compression into [0, π] rotation angles.", status: "Complete", tone: "ok" as const },
      { id: "M04", name: "QSVM core", detail: "8-qubit angle fidelity kernel SVM running on an exact statevector simulator.", status: "Complete", tone: "ok" as const },
      { id: "M05", name: "Quantum diagnostics", detail: "Circuit depth ledger, centered label alignment, and concentration sweep.", status: "Complete", tone: "ok" as const },
      { id: "M06", name: "Hybrid quantum neural network", detail: "Layer-wise gradient variance tracking under weighted binary cross-entropy.", status: "Complete", tone: "ok" as const },
    ],
  },
  {
    phase: "Phase III · Cascade & Dashboard",
    items: [
      { id: "M07", name: "Cascade and cost policy", detail: "Validation uncertainty band gating, multi-seed evaluation, and INR scenario table.", status: "Complete", tone: "ok" as const },
      { id: "M08", name: "Serving", detail: "FastAPI single/batch endpoints loading immutable bundle manifests with fallback.", status: "Complete", tone: "ok" as const },
      { id: "M09", name: "Dashboard completion", detail: "Unified design system, card-swap landing page, live trace, and ECharts tables.", status: "Complete", tone: "ok" as const },
    ],
  },
  {
    phase: "Phase IV · Robustness & Release",
    items: [
      { id: "M10", name: "Robustness and scale", detail: "Paired shot-noise sweeps, depolarization checks, and five-seed parity reports.", status: "Complete", tone: "ok" as const },
      { id: "M11", name: "Hardening and release", detail: "End-to-end Playwright/Axe coverage, artifact verification, and release bundle.", status: "Release candidate", tone: "accent" as const },
    ],
  },
];

export default function RoadmapPage() {
  return (
    <>
      <PageIntro
        eyebrow="07 · Delivery milestones"
        title="Development roadmap"
        description="Structured progression from the initial scaffold and chronological data discipline through validated hybrid serving and release hardening."
      />

      <KpiStrip
        columns={4}
        items={[
          { label: "Total milestones", value: 12, hint: "M00 through M11 tracked in docs" },
          { label: "Verified complete", value: 10, hint: "Data through scale & robustness" },
          { label: "Initial scaffold", value: 1, hint: "M00 baseline workspace" },
          { label: "Release status", value: "M11 RC", accent: true, hint: "Release candidate checks active" },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {phases.map((group) => (
          <Card key={group.phase} className="p-0 overflow-hidden h-full flex flex-col">
            <div className="border-b border-rule bg-elevated px-4 py-3">
              <h2 className="nc-eyebrow text-ink m-0">{group.phase}</h2>
            </div>
            <ol className="trace m-0 p-4">
              {group.items.map((item) => (
                <li key={item.id} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="font-mono text-xs font-medium text-ink">
                      {item.id} · {item.name}
                    </strong>
                    <Badge tone={item.tone}>{item.status}</Badge>
                  </div>
                  <p className="m-0 text-xs text-muted">{item.detail}</p>
                </li>
              ))}
            </ol>
          </Card>
        ))}
      </div>
    </>
  );
}
