"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ClerkAccount } from "@/components/auth/clerk";
import { NeedlecastMark } from "@/components/brand/mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/dialog";
import { MenuIcon, PanelLeftIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/utils";

export { ThemeToggle };

export const dashboardSections = [
  { href: "/overview", label: "Overview", code: "01", group: "Pipeline", hint: "System map & metrics" },
  { href: "/data", label: "Datasets", code: "02", group: "Pipeline", hint: "ULB splits & checksums" },
  { href: "/reduction", label: "Feature reduction", code: "03", group: "Pipeline", hint: "PCA to 8 qubit angles" },
  { href: "/scoring", label: "Scoring", code: "04", group: "Evaluation", hint: "Live trace & CSV batch" },
  { href: "/comparison", label: "Model comparison", code: "05", group: "Evaluation", hint: "Budgets, PR/ROC & cost" },
  { href: "/diagnostics", label: "Diagnostics", code: "06", group: "Evaluation", hint: "Circuits, kernel & noise" },
  { href: "/stream", label: "Live stream", code: "07", group: "Analyst desk", hint: "Watch transactions arrive" },
  { href: "/cases", label: "Case queue", code: "08", group: "Analyst desk", hint: "Review flagged cases" },
  { href: "/budget", label: "Review budget", code: "09", group: "Analyst desk", hint: "Frauds caught by workload" },
  { href: "/monitoring", label: "Monitoring", code: "10", group: "Analyst desk", hint: "Alerts, fallbacks & speed" },
  { href: "/roadmap", label: "Roadmap", code: "11", group: "Project", hint: "Milestone ledger" },
  { href: "/compliance", label: "Compliance", code: "12", group: "Project", hint: "Standards, risks & audit" },
] as const;

const navGroups = ["Pipeline", "Evaluation", "Analyst desk", "Project"] as const;

export function Navigation({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const path = usePathname();
  return (
    <nav aria-label="Workspace" className="flex flex-col gap-5">
      {navGroups.map((group) => {
        const items = dashboardSections.filter((item) => item.group === group);
        return (
          <div key={group} className="flex flex-col gap-1">
            {!collapsed && (
              <div className="px-2.5 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">
                {group}
              </div>
            )}
            {items.map(({ href, label, code, hint }) => {
              const active = path === href;
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? `${code} ${label} — ${hint}` : undefined}
                  className={cn(
                    "group relative flex items-start gap-2.5 border px-2.5 py-2 text-[13px] no-underline transition-colors",
                    active
                      ? "border-[var(--nc-wash-border)] bg-wash text-ink font-medium"
                      : "border-transparent text-muted hover:bg-elevated hover:text-ink",
                    collapsed && "justify-center items-center px-2 py-2.5",
                  )}
                >
                  {active && !collapsed && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-0.5 bg-accent"
                    />
                  )}
                  <span
                    className={cn(
                      "font-mono text-[10px] tracking-[0.08em] pt-0.5 shrink-0",
                      active ? "text-accent" : "text-subtle",
                    )}
                  >
                    {code}
                  </span>
                  {!collapsed && (
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate">{label}</span>
                      <span className="mt-0.5 block truncate text-[11px] font-normal text-muted">
                        {hint}
                      </span>
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

export function DashboardTopbar({
  mode,
  runId,
  collapsed,
  onToggleCollapse,
  onOpenMobileMenu,
}: {
  mode: "stub" | "live" | "offline";
  runId: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobileMenu: () => void;
}) {
  const path = usePathname();
  const currentSection = dashboardSections.find((item) => item.href === path);

  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open workspace navigation"
            className="inline-flex h-8 w-8 items-center justify-center border border-rule-strong bg-elevated text-ink hover:border-accent md:hidden"
          >
            <MenuIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="hidden md:inline-flex h-8 w-8 items-center justify-center border border-rule text-muted hover:border-rule-strong hover:text-ink"
          >
            <PanelLeftIcon className="h-4 w-4" />
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-sans text-[14px] font-semibold tracking-tight text-ink no-underline"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center border border-[var(--nc-wash-border)] bg-wash text-accent">
              <NeedlecastMark className="h-4 w-4" />
            </span>
            <span>Needlecast</span>
          </Link>
          <span className="hidden sm:inline text-rule-strong font-mono text-xs">/</span>
          <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-[0.12em] text-muted truncate">
            {currentSection ? `${currentSection.code} ${currentSection.label}` : "Research workspace"}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <Badge
            tone={mode === "live" ? "live" : "stub"}
            title={mode === "live" ? `Active run: ${runId}` : mode === "offline" ? "The scoring API is not connected" : "Sample demo mode"}
          >
            <span
              aria-hidden="true"
              className={cn("h-1.5 w-1.5 rounded-full", mode === "live" ? "bg-accent" : "bg-warn")}
            />
            {mode === "live" ? (
              <span className="max-w-[140px] truncate">Live · {runId}</span>
            ) : (
              <span>{mode === "offline" ? "API offline" : "Sample demo"}</span>
            )}
          </Badge>
          <ClerkAccount />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

export function MobileNavDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Workspace navigation">
      <div className="flex flex-col gap-4">
        <Navigation onNavigate={onClose} />
        <div className="border-t border-rule pt-3">
          <Link
            href="/"
            onClick={onClose}
            className="font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-accent no-underline"
          >
            ← Back to landing page
          </Link>
        </div>
      </div>
    </Sheet>
  );
}

export function useSidebarState() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  return { collapsed, setCollapsed, mobileOpen, setMobileOpen };
}
