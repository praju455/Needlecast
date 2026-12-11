"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NeedlecastMark } from "@/components/brand/mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/dialog";
import { MenuIcon, PanelLeftIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/utils";

export { ThemeToggle };

export const dashboardSections = [
  { href: "/overview", label: "Overview", code: "01" },
  { href: "/data", label: "Datasets", code: "02" },
  { href: "/reduction", label: "Feature reduction", code: "03" },
  { href: "/scoring", label: "Scoring", code: "04" },
  { href: "/comparison", label: "Model comparison", code: "05" },
  { href: "/diagnostics", label: "Diagnostics", code: "06" },
  { href: "/roadmap", label: "Roadmap", code: "07" },
] as const;

export function Navigation({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const path = usePathname();
  return (
    <nav aria-label="Workspace" className="flex flex-col gap-1">
      {dashboardSections.map(({ href, label, code }) => {
        const active = path === href;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={collapsed ? label : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-xs border px-2.5 py-2 text-[13px] no-underline transition-colors whitespace-nowrap",
              active
                ? "border-[var(--nc-wash-border)] bg-wash text-accent font-semibold"
                : "border-transparent text-muted hover:bg-elevated hover:text-ink",
              collapsed && "justify-center px-2",
            )}
          >
            <span className="font-mono text-[10px] tracking-[0.08em] text-subtle">{code}</span>
            {!collapsed && <span>{label}</span>}
          </Link>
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
  mode: "stub" | "live";
  runId: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobileMenu: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open workspace navigation"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xs border border-rule-strong bg-elevated text-ink hover:border-accent md:hidden"
          >
            <MenuIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-xs border border-rule text-muted hover:border-rule-strong hover:text-ink"
          >
            <PanelLeftIcon className="h-4 w-4" />
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-sans text-[19px] font-black tracking-[-0.06em] text-ink no-underline"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xs border border-[var(--nc-wash-border)] bg-wash text-accent">
              <NeedlecastMark className="h-5 w-5" />
            </span>
            <span>Needlecast</span>
          </Link>
          <span className="hidden sm:inline text-rule-strong">/</span>
          <span className="hidden sm:inline font-mono text-xs text-muted truncate">Research workspace</span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Badge tone={mode === "live" ? "live" : "stub"} title={mode === "live" ? `Active run: ${runId}` : "Sample demo mode"}>
            <span
              aria-hidden="true"
              className={cn("h-1.5 w-1.5 rounded-full", mode === "live" ? "bg-accent" : "bg-warn")}
            />
            {mode === "live" ? (
              <span className="max-w-[130px] truncate">Live · {runId}</span>
            ) : (
              <span>Sample demo</span>
            )}
          </Badge>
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
