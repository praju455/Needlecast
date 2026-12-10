"use client";

import Link from "next/link";
import { useState } from "react";
import { NeedlecastMark } from "@/components/brand/mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/dialog";
import { ArrowRightIcon, ArrowUpRightIcon, MenuIcon } from "@/components/ui/icons";

const navLinks = [
  { href: "#problem", label: "Problem" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#results", label: "Results" },
  { href: "#under-the-hood", label: "Under the hood" },
] as const;

export function MarketingNav() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const githubUrl = process.env.NEXT_PUBLIC_GITHUB_URL?.trim();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--nc-landing-rule)] bg-[color-mix(in_srgb,var(--nc-landing-bg)_92%,transparent)] text-ink backdrop-blur-md">
      <div className="mx-auto flex h-15 max-w-[1220px] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 font-mono text-sm font-semibold tracking-tight text-ink no-underline"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xs border border-[var(--nc-wash-border)] bg-wash text-accent">
              <NeedlecastMark className="h-5 w-5" />
            </span>
            <span>Needlecast</span>
          </Link>

          <nav aria-label="Landing sections" className="hidden md:flex items-center gap-5">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-[13px] text-muted no-underline transition-colors hover:text-ink"
              >
                {item.label}
              </a>
            ))}
            {githubUrl && (
              <a
                href={githubUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[13px] text-muted no-underline transition-colors hover:text-ink"
              >
                <span>GitHub</span>
                <ArrowUpRightIcon className="h-3.5 w-3.5" />
              </a>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <ThemeToggle />
          <ButtonLink
            href="/overview"
            variant="primary"
            size="sm"
            ticks
            className="hidden sm:inline-flex h-9 px-3.5 text-xs font-semibold"
          >
            <span>Open dashboard</span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </ButtonLink>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xs border border-[var(--nc-landing-rule)] bg-[var(--nc-landing-card)] text-ink md:hidden"
          >
            <MenuIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <Sheet open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Navigation">
        <nav aria-label="Mobile landing navigation" className="flex flex-col gap-2">
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              className="rounded-xs border border-transparent px-3 py-2 text-sm text-muted hover:border-rule hover:bg-elevated hover:text-ink no-underline"
            >
              {item.label}
            </a>
          ))}
          {githubUrl && (
            <a
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-xs px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-ink no-underline"
            >
              <span>GitHub</span>
              <ArrowUpRightIcon className="h-3.5 w-3.5" />
            </a>
          )}
          <div className="mt-3 border-t border-rule pt-4">
            <ButtonLink
              href="/overview"
              variant="primary"
              ticks
              className="w-full"
              onClick={() => setDrawerOpen(false)}
            >
              <span>Open dashboard</span>
              <ArrowRightIcon className="h-4 w-4" />
            </ButtonLink>
          </div>
        </nav>
      </Sheet>
    </header>
  );
}
