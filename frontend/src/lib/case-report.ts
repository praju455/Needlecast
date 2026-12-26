import type { jsPDF } from "jspdf";
import { actionLabels, rulesReasons } from "./assistant";
import { caseStatuses, type FraudCase } from "./cases";

export const routeLabels = {
  classical_only: "XGBoost only",
  quantum_rescored: "XGBoost + QSVM second opinion",
  classical_fallback: "XGBoost fallback",
} as const;

const share = (value: number) => `${(value * 100).toFixed(1)}%`;
const when = (value: string) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/** The built-in PDF fonts cover Latin text only. */
export function printable(text: string) {
  return text
    .replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2009\u202f]/g, " ").replace(/\u20b9/g, "Rs ").replace(/\t/g, "  ")
    .replace(/[^\n\x20-\x7e\xa0-\xff]/gu, "?");
}

export function reportSections(item: FraudCase): { title: string; rows?: [string, string][]; text?: string[] }[] {
  const { result } = item;
  const quantum = result.quantum
    ? share(result.quantum.score)
    : result.fallback_reason === "quantum_timeout"
      ? "Timed out, XGBoost decision applied"
      : result.fallback_reason
        ? "Unavailable, XGBoost decision applied"
        : "Not needed, score outside the routing band";
  const shap = result.evidence?.shap ?? [];
  const matches = result.evidence?.support_similarities ?? [];
  return [
    {
      title: "Analyst decision",
      rows: [["Status", caseStatuses[item.status]]],
      text: [item.notes || "No notes recorded."],
    },
    ...(item.verdict
      ? [{
          title: "Suggested verdict",
          rows: [
            ["Suggestion", actionLabels[item.verdict.action]],
            ["Next step", item.verdict.next_step],
          ] as [string, string][],
          text: [
            item.verdict.summary,
            item.verdict.source === "ai"
              ? `Written by AI (${item.verdict.model}) from the model scores. The analyst decides.`
              : item.verdict.rules_reason ? rulesReasons[item.verdict.rules_reason] : "Written by fixed rules.",
          ],
        }]
      : []),
    {
      title: "Transaction and model decision",
      rows: [
        ["Source", `${item.origin}${item.recorded ? " (recorded replay)" : ""}`],
        ["Opened", when(item.createdAt)],
        ["Amount (dataset units)", item.amount.toFixed(2)],
        ["Recommendation", result.decision === "review" ? "Send to review" : "Clear"],
        ["Final score", share(result.final_score)],
        ["Review threshold", result.threshold == null ? "Review disabled" : share(result.threshold)],
        ["Scoring route", routeLabels[result.route]],
      ],
    },
    {
      title: "Model scores",
      rows: [
        ["XGBoost score", share(result.classical.score)],
        ["QSVM second opinion", quantum],
        ...(result.classical_decision
          ? [["XGBoost alone would", result.classical_decision === "review" ? "Send to review" : "Clear"] as [string, string]]
          : []),
      ],
    },
    {
      title: "Why it was flagged: strongest XGBoost inputs",
      rows: shap.map((entry) => [
        entry.feature,
        `${entry.margin_contribution >= 0 ? "+" : ""}${entry.margin_contribution.toFixed(3)} (${entry.margin_contribution >= 0 ? "raises" : "lowers"} risk)`,
      ]),
      text: [
        shap.length
          ? "TreeSHAP contributions to the raw XGBoost margin. V1-V28 are anonymized by the dataset provider."
          : "Feature contributions were not recorded for this case.",
      ],
    },
    ...(matches.length
      ? [{
          title: "Nearest QSVM training references",
          rows: matches.map((value, index): [string, string] => [`Match ${index + 1}`, `${share(value)} similar`]),
        }]
      : []),
    {
      title: "Decision history",
      rows: item.history.map((entry): [string, string] => [when(entry.at), caseStatuses[entry.status]]),
      text: item.history.length ? undefined : ["No analyst decision has been saved."],
    },
    {
      title: "Provenance",
      rows: [
        ["Model bundle", result.bundle_id],
        ["Policy", result.policy_id],
        ["Request ID", result.request_id],
      ],
    },
  ];
}

export function drawReport(pdf: jsPDF, item: FraudCase) {
  const left = 18;
  const width = 174;
  let y = 20;
  const room = (height: number) => {
    if (y + height > 280) {
      pdf.addPage();
      y = 20;
    }
  };
  const line = (text: string, x: number, maximum: number) => {
    for (const part of pdf.splitTextToSize(printable(text), maximum) as string[]) {
      room(5);
      pdf.text(part, x, y);
      y += 5;
    }
  };

  pdf.setFont("helvetica", "bold").setFontSize(17).text("Needlecast fraud case report", left, y);
  y += 7;
  pdf.setFont("helvetica", "normal").setFontSize(10).setTextColor(90);
  pdf.text(printable(`${item.id}  |  Generated ${when(new Date().toISOString())}`), left, y);
  y += 9;

  for (const section of reportSections(item)) {
    room(18);
    pdf.setDrawColor(210).line(left, y - 4, left + width, y - 4);
    pdf.setFont("helvetica", "bold").setFontSize(11).setTextColor(23, 69, 240);
    pdf.text(printable(section.title), left, y + 1);
    y += 7;
    pdf.setFontSize(9.5).setTextColor(30);
    for (const [name, value] of section.rows ?? []) {
      const parts = pdf.splitTextToSize(printable(value), width - 62) as string[];
      room(parts.length * 5);
      pdf.setFont("helvetica", "normal").text(printable(name), left, y);
      pdf.setFont("helvetica", "bold").text(parts, left + 62, y, { lineHeightFactor: 1.49 });
      y += parts.length * 5;
    }
    pdf.setFont("helvetica", "normal");
    for (const text of section.text ?? []) line(text, left, width);
    y += 5;
  }

  pdf.setFontSize(8.5).setTextColor(90);
  if (printable(item.notes).split("?").length > item.notes.split("?").length) {
    line("Some characters in the notes cannot be printed in this PDF. Read the full notes in the case queue.", left, width);
  }
  line("Research prototype. Scores support an analyst's review and do not decide payments.", left, width);
}

export async function downloadReport(item: FraudCase) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  drawReport(pdf, item);
  pdf.save(`needlecast-${item.id}.pdf`);
}
