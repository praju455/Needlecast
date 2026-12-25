"use client";

import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import useSWR from "swr";

import { PlaceholderBanner } from "@/components/common/placeholder-banner";
import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
import { benchmarks, type DatasetId } from "@/lib/benchmarks";
import { readActiveRun, readEvidence, type PublishedRun } from "@/lib/api";

type Mode = "stub" | "live";

interface WorkspaceContextValue {
  dataset: DatasetId;
  setDataset: (dataset: DatasetId) => void;
  mode: Mode;
  runId: string;
  runInput: string;
  activeRun: PublishedRun | undefined;
  setModeChoice: (mode: Mode) => void;
  setRunInput: (value: string) => void;
  submitRun: (event: FormEvent<HTMLFormElement>) => void;
}

const Workspace = createContext<WorkspaceContextValue>({
  dataset: "ulb",
  setDataset: () => {},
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
  const [dataset, setDataset] = useState<DatasetId>("ulb");
  const [runId, setRunId] = useState("active");
  const [runInput, setRunInput] = useState("active");

  function submitRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRunId(runInput.trim() || "active");
  }

  return (
    <Workspace.Provider
      value={{ dataset, setDataset, mode, runId, runInput, activeRun, setModeChoice, setRunInput, submitRun }}
    >
      {children}
    </Workspace.Provider>
  );
}

export function DatasetSwitch() {
  const { dataset, setDataset } = useEvidenceSource();
  return (
    <div className="actions m-0" role="group" aria-label="Dataset">
      {(Object.keys(benchmarks) as DatasetId[]).map((id) => (
        <Button
          key={id}
          size="sm"
          variant={dataset === id ? "primary" : "secondary"}
          aria-pressed={dataset === id}
          onClick={() => setDataset(id)}
        >
          {benchmarks[id].label}
        </Button>
      ))}
    </div>
  );
}

export function EvidenceSourceControls({ scoring = false }: { scoring?: boolean }) {
  const { dataset, mode, runId, runInput, activeRun, setModeChoice, setRunInput, submitRun } =
    useEvidenceSource();

  if (!scoring && dataset === "ieee") {
    return (
      <div className="mb-5 border border-rule bg-surface px-4 py-3">
        <DatasetSwitch />
      </div>
    );
  }

  return (
    <div className="mb-5 space-y-2.5">
      <div className="flex flex-wrap items-end justify-between gap-3 border border-rule bg-surface px-4 py-3">
        <div className="flex flex-wrap items-end gap-3">
          {!scoring && <DatasetSwitch />}
          <label className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted">
            Data source
            <select
              value={mode}
              onChange={(event) => setModeChoice(event.target.value === "live" ? "live" : "stub")}
              className="mt-1 font-sans normal-case tracking-normal text-[13px] font-medium h-[34px] py-1"
            >
              <option value="stub">Sample demo</option>
              <option value="live">Published runs</option>
            </select>
          </label>
          {mode === "live" && !scoring && (
            <form onSubmit={submitRun} className="source-form">
              <label className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted">
                Published run ID
                <input
                  value={runInput}
                  maxLength={64}
                  pattern="[a-z0-9][a-z0-9_\-]{0,63}"
                  onChange={(event) => setRunInput(event.target.value)}
                  className="mt-1 font-mono normal-case tracking-normal text-[13px] h-[34px] py-1"
                />
              </label>
              <Button variant="secondary" size="sm" type="submit" className="h-[34px]">
                Load run
              </Button>
            </form>
          )}
        </div>

        <div className="hidden lg:flex items-center gap-4 font-mono text-[11px] text-muted">
          <span>Dataset: ULB fraud (0.172%)</span>
          <span className="text-rule-strong">·</span>
          <span>Stage 2: Statevector QSVM</span>
          {activeRun && (
            <>
              <span className="text-rule-strong">·</span>
              <span className="text-ink">Seed {activeRun.seed}</span>
            </>
          )}
        </div>
      </div>

      {mode === "stub" ? (
        <PlaceholderBanner />
      ) : (
        <aside aria-label="Data notice" className="notice notice-live m-0">
          <CheckIcon className="h-4 w-4 shrink-0" />
          <strong>{scoring ? "Live scoring" : "Published run evidence"}</strong>
          <span>
            {scoring
              ? activeRun
                ? `Using ${activeRun.run_id}`
                : "Checking the active model"
              : runId === "active"
                ? "Using the active run"
                : `Requested run ${runId}`}
          </span>
        </aside>
      )}
    </div>
  );
}

export function useEvidenceSource() {
  return useContext(Workspace);
}

export function usePublishedEvidence() {
  const { mode, runId } = useEvidenceSource();
  return useSWR(mode === "live" ? ["run-evidence", runId] : null, ([, id]) => readEvidence(id), {
    shouldRetryOnError: false,
  });
}
