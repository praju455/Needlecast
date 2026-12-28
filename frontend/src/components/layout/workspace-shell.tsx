"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  EvidenceSourceControls,
  EvidenceSourceProvider,
  useEvidenceSource,
} from "@/components/common/evidence-source";
import {
  DashboardTopbar,
  dashboardSections,
  MobileNavDrawer,
  Navigation,
  useSidebarState,
} from "@/components/layout/navigation";
import { IeeeBenchmark } from "@/components/run/ieee-benchmark";
import { cn } from "@/components/ui/utils";

function WorkspaceChrome({ children }: { children: ReactNode }) {
  const { dataset, mode, runId, activeRun } = useEvidenceSource();
  const { collapsed, setCollapsed, mobileOpen, setMobileOpen } = useSidebarState();
  const path = usePathname();
  const scoring = path === "/scoring";
  const desk = dashboardSections.some((item) => item.href === path && item.group === "Analyst desk");
  // The compliance page reads live deployment facts, so the demo/benchmark switch does not apply.
  const compliance = path === "/compliance";
  const benchmarkPage = !scoring && !desk && !compliance && path !== "/roadmap";
  const requestedRun = scoring || desk ? "active" : runId;
  const resolvedRunLabel = requestedRun === "active" ? activeRun?.run_id ?? "active" : requestedRun;

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <a className="skip" href="#workspace-content">
        Skip to content
      </a>

      <DashboardTopbar
        mode={desk ? (activeRun ? "live" : "offline") : mode}
        runId={resolvedRunLabel}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        onOpenMobileMenu={() => setMobileOpen(true)}
      />

      <MobileNavDrawer open={mobileOpen} onClose={() => setMobileOpen(false)} />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1">
        <aside
          className={cn(
            "hidden md:flex shrink-0 flex-col justify-between border-r border-rule bg-surface py-5 transition-[width] duration-200",
            collapsed ? "w-16 px-2" : "w-64 px-3",
          )}
        >
          <Navigation collapsed={collapsed} />
          <div className="space-y-3 border-t border-rule pt-4">
            {!collapsed && (
              <div className="border border-rule bg-elevated px-3 py-2.5 space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-subtle">
                  Execution backend
                </div>
                <div className="font-mono text-[11.5px] text-ink">
                  XGBoost + QSVM simulator
                </div>
                <div className="text-[11px] text-muted">
                  Chronological ULB benchmark
                </div>
              </div>
            )}
            <Link
              href="/"
              title="Back to landing page"
              className={cn(
                "flex items-center gap-2 border border-transparent px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted hover:border-rule hover:bg-elevated hover:text-accent no-underline",
                collapsed && "justify-center px-1",
              )}
            >
              <span>←</span>
              {!collapsed && <span>Landing page</span>}
            </Link>
          </div>
        </aside>

        <main
          id="workspace-content"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-5 sm:px-8 sm:py-6 outline-none"
        >
          {!desk && !compliance && <EvidenceSourceControls scoring={scoring || !benchmarkPage} />}
          <div className="space-y-6">
            {benchmarkPage && dataset === "ieee" ? <IeeeBenchmark /> : children}
          </div>
          <footer className="mt-10 border-t border-rule pt-4 flex flex-wrap items-center justify-between gap-3 font-mono text-xs text-muted">
            <div className="flex items-center gap-2">
              <span>Needlecast</span>
              <span>v{process.env.NEXT_PUBLIC_APP_VERSION}</span>
            </div>
            <span>Research prototype · simulator-first · not a payment-decision system</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  return (
    <EvidenceSourceProvider>
      <WorkspaceChrome>{children}</WorkspaceChrome>
    </EvidenceSourceProvider>
  );
}
