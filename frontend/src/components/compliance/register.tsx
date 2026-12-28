"use client";

import { useState } from "react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScroll } from "@/components/ui/table";
import {
  controlLabels, controls, riskLabels, risks, standards, standardStatus,
  type Control, type ControlStatus, type RiskStatus,
} from "@/lib/compliance";

const controlTones: Record<ControlStatus, BadgeTone> = { implemented: "ok", partial: "warn", missing: "danger" };
const riskTones: Record<RiskStatus, BadgeTone> = { mitigated: "ok", partial: "warn", open: "danger" };
const levelTones: Record<string, BadgeTone> = { low: "info", medium: "warn", high: "danger" };

function Filter<T extends string>({ label, value, options, onChange }: {
  label: string; value: T | "all"; options: Record<T, string>; onChange: (value: T | "all") => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as T | "all")}>
        <option value="all">All</option>
        {(Object.entries(options) as [T, string][]).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

function ControlList({ items }: { items: Control[] }) {
  if (!items.length) return <Card><p className="m-0 text-sm text-muted">No controls match this filter.</p></Card>;
  return (
    <ul className="m-0 list-none space-y-3 p-0">
      {items.map((control) => (
        <li key={control.id}>
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <CardTitle>{control.title}</CardTitle>
              <Badge tone={controlTones[control.status]}>{controlLabels[control.status]}</Badge>
            </div>
            <p className="mt-2 mb-1 text-xs text-muted">
              {control.standards.map((id) => standards.find((item) => item.id === id)?.code).join(" · ")}
            </p>
            <p className="m-0 text-sm">{control.summary}</p>
            {control.gap && <p className="mt-1.5 mb-0 text-sm text-muted"><strong>Gap:</strong> {control.gap}</p>}
            {control.evidence.length > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-muted">Evidence ({control.evidence.length} files)</summary>
                <ul className="mt-1.5 mb-0 pl-5 font-mono text-xs text-muted">
                  {control.evidence.map((path) => <li key={path} className="break-all">{path}</li>)}
                </ul>
              </details>
            )}
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function StandardsOverview() {
  const [status, setStatus] = useState<ControlStatus | "all">("all");
  const [standard, setStandard] = useState<string>("all");
  const names = Object.fromEntries(standards.map((item) => [item.id, item.code]));
  return (
    <div className="space-y-5">
      <div className="grid-cards">
        {standards.map((item) => {
          const state = standardStatus(item.id);
          const mapped = controls.filter((control) => control.standards.includes(item.id));
          const done = mapped.filter((control) => control.status === "implemented").length;
          return (
            <Card key={item.id}>
              <CardHeader>
                <div>
                  <CardTitle>{item.code}</CardTitle>
                  <CardDescription className="mt-1">{item.title}</CardDescription>
                </div>
                <Badge tone={controlTones[state]}>{controlLabels[state]}</Badge>
              </CardHeader>
              <p className="m-0 text-sm">{item.purpose}</p>
              <p className="mt-2 mb-0 text-sm text-muted">{item.relation}</p>
              <p className="mt-2 mb-0 text-xs text-muted">{done} of {mapped.length} mapped controls implemented</p>
            </Card>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Filter label="Standard" value={standard} options={names} onChange={setStandard} />
        <Filter label="Status" value={status} options={controlLabels} onChange={setStatus} />
      </div>
      <ControlList
        items={controls.filter(
          (control) =>
            (status === "all" || control.status === status) &&
            (standard === "all" || control.standards.includes(standard)),
        )}
      />
    </div>
  );
}

export function SecurityChecklist() {
  const [status, setStatus] = useState<ControlStatus | "all">("all");
  const items = controls.filter((control) => control.security);
  const count = (value: ControlStatus) => items.filter((control) => control.status === value).length;
  return (
    <div className="space-y-4">
      <p className="m-0 text-sm text-muted" role="status">
        {count("implemented")} implemented · {count("partial")} partially implemented · {count("missing")} not implemented
      </p>
      <Filter label="Checklist status" value={status} options={controlLabels} onChange={setStatus} />
      <ControlList items={items.filter((control) => status === "all" || control.status === status)} />
    </div>
  );
}

export function RiskRegister() {
  const [status, setStatus] = useState<RiskStatus | "all">("all");
  const visible = risks.filter((risk) => status === "all" || risk.status === status);
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>AI risk register</CardTitle>
          <CardDescription className="mt-1">Severity and likelihood are draft estimates for the team to confirm, not measurements.</CardDescription>
        </div>
        <Filter label="Risk status" value={status} options={riskLabels} onChange={setStatus} />
      </CardHeader>
      {visible.length === 0 ? (
        <p className="m-0 text-sm text-muted">No risks have this status.</p>
      ) : (
        <TableScroll label="AI risk register">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Risk</TableHead><TableHead>Severity</TableHead><TableHead>Likelihood</TableHead>
                <TableHead>Mitigation and gap</TableHead><TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((risk) => (
                <TableRow key={risk.id}>
                  <TableCell><strong className="block">{risk.title}</strong><span className="text-xs text-muted">{risk.description}</span></TableCell>
                  <TableCell><Badge tone={levelTones[risk.severity]}>{risk.severity}</Badge></TableCell>
                  <TableCell><Badge tone={levelTones[risk.likelihood]}>{risk.likelihood}</Badge></TableCell>
                  <TableCell className="min-w-72">{risk.mitigation}<span className="mt-1 block text-xs text-muted">Gap: {risk.gap}</span></TableCell>
                  <TableCell><Badge tone={riskTones[risk.status]}>{riskLabels[risk.status]}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
    </Card>
  );
}
