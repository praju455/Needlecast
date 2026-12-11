"use client";

import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import useSWR from "swr";

import { PlaceholderBanner } from "@/components/common/placeholder-banner";
import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
import { readActiveRun, readEvidence, type PublishedRun } from "@/lib/api";

type Mode = "stub" | "live";

interface WorkspaceContextValue {
  mode: Mode;
  runId: string;
  runInput: string;
  activeRun: PublishedRun | undefined;
  setModeChoice: (mode: Mode) => void;
  setRunInput: (value: string) => void;
  submitRun: (event: FormEvent<HTMLFormElement>) => void;
}

const Workspace = createContext<WorkspaceContextValue>({
  mode: "stub",
  runId: "active",
  runInput: "active",
  activeRun: undefined,
  setModeChoice: () => {},
  setRunInput: () => {},
  submitRun: () => {},
});

export function EvidenceSourceProvider({ children }: { children: ReactNode }) {
  const [modeChoice, setModeChoice] = useState<Mode>();
  const { data: activeRun } = useSWR("active-score-run", readActiveRun, { shouldRetryOnError: false });
  const mode: Mode = modeChoice ?? (activeRun ? "live" : "stub");
  const [runId, setRunId] = useState("active");
  const [runInput, setRunInput] = useState("active");

  function submitRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRunId(runInput.trim() || "active");
  }

  return (
    <Workspace.Provider
      value={{ mode, runId, runInput, activeRun, setModeChoice, setRunInput, submitRun }}
    >
      {children}
    </Workspace.Provider>
  );
}

export function EvidenceSourceControls({ scoring = false }: { scoring?: boolean }) {
  const { mode, runId, runInput, activeRun, setModeChoice, setRunInput, submitRun } = useEvidenceSource();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border border-rule bg-surface p-3.5 rounded-xs">
        <div className="source-controls m-0">
          <label className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            Data source
            <select
              value={mode}
              onChange={(event) => setModeChoice(event.target.value === "live" ? "live" : "stub")}
              className="mt-1 font-sans normal-case tracking-normal text-[13px] font-medium"
            >
              <option value="stub">Sample demo</option>
              <option value="live">Published runs</option>
            </select>
          </label>
          {mode === "live" && !scoring && (
            <form onSubmit={submitRun} className="source-form">
              <label className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                Published run ID
                <input
                  value={runInput}
                  maxLength={64}
                  pattern="[a-z0-9][a-z0-9_\-]{0,63}"
                  onChange={(event) => setRunInput(event.target.value)}
                  className="mt-1 font-mono normal-case tracking-normal text-[13px]"
                />
              </label>
              <Button variant="secondary" size="sm" type="submit" className="h-[34px]">
                Load run
              </Button>
            </form>
          )}
        </div>
      </div>

      {mode === "stub" ? (
        <PlaceholderBanner />
      ) : (
        <aside aria-label="Data notice" className="notice notice-live">
          <CheckIcon className="h-4 w-4 shrink-0" />
          <strong>{scoring ? "Live scoring" : "Published run evidence"}</strong>
          <span>
            {scoring
              ? activeRun ? `Using ${activeRun.run_id}` : "Checking the active model"
              : runId === "active" ? "Using the active run" : `Requested run ${runId}`}
          </span>
        </aside>
      )}
    </>
  );
}

export function EvidenceSource({ children }: { children: ReactNode }) {
  return (
    <EvidenceSourceProvider>
      <EvidenceSourceControls />
      {children}
    </EvidenceSourceProvider>
  );
}

export function useEvidenceSource() {
  return useContext(Workspace);
}

export function usePublishedEvidence() {
  const { mode, runId } = useEvidenceSource();
  return useSWR(
    mode === "live" ? ["published-evidence", runId] : null,
    ([, id]) => readEvidence(id),
    { shouldRetryOnError: false },
  );
}
