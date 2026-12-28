import content from "@/content/compliance.json";

export type ControlStatus = "implemented" | "partial" | "missing";
export type RiskStatus = "mitigated" | "partial" | "open";
export type Control = (typeof content.controls)[number] & { status: ControlStatus };
export type Risk = (typeof content.risks)[number] & { status: RiskStatus };

export const standards = content.standards;
export const controls = content.controls as Control[];
export const risks = content.risks as Risk[];
export const reviewedOn = content.reviewed;

export const controlLabels: Record<ControlStatus, string> = {
  implemented: "Implemented",
  partial: "Partially implemented",
  missing: "Not implemented",
};

export const riskLabels: Record<RiskStatus, string> = {
  mitigated: "Mitigated",
  partial: "Partially mitigated",
  open: "Open",
};

/** A standard is only as complete as the controls mapped to it. */
export function standardStatus(id: string): ControlStatus {
  const mapped = controls.filter((control) => control.standards.includes(id));
  if (mapped.every((control) => control.status === "implemented")) return "implemented";
  if (mapped.every((control) => control.status === "missing")) return "missing";
  return "partial";
}
