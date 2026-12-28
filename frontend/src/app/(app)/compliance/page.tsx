"use client";

import { useState } from "react";
import { PageIntro } from "@/components/common/page-intro";
import { HumanOversight, ModelTransparency } from "@/components/compliance/records";
import { RiskRegister, SecurityChecklist, StandardsOverview } from "@/components/compliance/register";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { reviewedOn } from "@/lib/compliance";

const sections = [
  { id: "standards", label: "Standards", view: StandardsOverview },
  { id: "risks", label: "AI risks", view: RiskRegister },
  { id: "transparency", label: "Traceability", view: ModelTransparency },
  { id: "oversight", label: "Human oversight", view: HumanOversight },
  { id: "security", label: "Security", view: SecurityChecklist },
];

export default function CompliancePage() {
  const [section, setSection] = useState(sections[0].id);
  return (
    <>
      <PageIntro
        eyebrow="12 · Project"
        title="Standards and compliance"
        description="How Needlecast lines up with four ISO/IEC standards, what is missing, and the records behind each model decision."
      />
      <div role="note" className="border border-rule bg-elevated px-4 py-3 text-sm">
        <strong>Not certified and not assessed.</strong> These are self-assessed alignment checklists using the standards as
        references. No auditor has reviewed them, and nothing here shows conformity. Last reviewed {reviewedOn}.
      </div>
      <Tabs value={section} onValueChange={setSection}>
        <TabsList label="Compliance sections">
          {sections.map((item) => <TabsTrigger key={item.id} value={item.id}>{item.label}</TabsTrigger>)}
        </TabsList>
        {sections.map(({ id, view: View }) => (
          <TabsContent key={id} value={id}><View /></TabsContent>
        ))}
      </Tabs>
    </>
  );
}
