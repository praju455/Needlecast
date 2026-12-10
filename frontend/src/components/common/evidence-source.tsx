"use client";

import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import useSWR from "swr";

import { PlaceholderBanner } from "@/components/common/placeholder-banner";
import { readActiveRun, readEvidence } from "@/lib/api";

type Mode = "stub" | "live";
const Workspace = createContext<{ mode: Mode; runId: string }>({ mode: "stub", runId: "active" });

export function EvidenceSource({ children }: { children: ReactNode }) {
  const [modeChoice, setMode] = useState<Mode>();
  const { data: activeRun } = useSWR("active-score-run", readActiveRun, { shouldRetryOnError: false });
  const mode = modeChoice ?? (activeRun ? "live" : "stub");
  const [runId, setRunId] = useState("active");
  const [runInput, setRunInput] = useState("active");

  function chooseRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRunId(runInput.trim() || "active");
  }

  return <Workspace.Provider value={{ mode, runId }}>
    <div className="source-controls">
      <label>Data source
        <select value={mode} onChange={event => setMode(event.target.value === "live" ? "live" : "stub")}>
          <option value="stub">Sample demo</option>
          <option value="live">Published runs</option>
        </select>
      </label>
      {mode === "live" && <form onSubmit={chooseRun} className="source-form">
        <label>Published run ID
          <input value={runInput} maxLength={64} pattern="[a-z0-9][a-z0-9_\-]{0,63}" onChange={event => setRunInput(event.target.value)} />
        </label>
        <button className="secondary" type="submit">Load run</button>
      </form>}
    </div>
    {mode === "stub" ? <PlaceholderBanner /> : <aside aria-label="Data notice" className="notice notice-live">
      <strong>Published run evidence</strong>
      <span>{runId === "active" ? "Using the active run" : `Requested run ${runId}`}</span>
    </aside>}
    {children}
  </Workspace.Provider>;
}

export function useEvidenceSource() {
  return useContext(Workspace);
}

export function usePublishedEvidence() {
  const { mode, runId } = useEvidenceSource();
  return useSWR(mode === "live" ? ["published-evidence", runId] : null,
    ([, id]) => readEvidence(id), { shouldRetryOnError: false });
}
