"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ClerkAccount } from "@/components/auth/clerk";
import { NeedlecastMark } from "@/components/brand/mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/dialog";
import { ArrowRightIcon, ArrowUpRightIcon, MenuIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/utils";

const navLinks = [
  { id: "problem", href: "#problem", code: "01", label: "The story" },
  { id: "how-it-works", href: "#how-it-works", code: "02", label: "How it works" },
  { id: "results", href: "#results", code: "03", label: "Results" },
  { id: "under-the-hood", href: "#under-the-hood", code: "04", label: "Under the hood" },
] as const;

export function MarketingNav() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeId, setActiveId] = useState<string>("problem");
  const [scrolled, setScrolled] = useState(false);
  const githubUrl = process.env.NEXT_PUBLIC_GITHUB_URL?.trim();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = navLinks
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);
    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: 0.05 },
    );
    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 bg-canvas/85 text-ink backdrop-blur-xl transition-shadow duration-200",
        scrolled && "shadow-[0_8px_30px_rgba(56,14,130,0.12)]",
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1220px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Left: Brand anchor + version tag */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 text-ink no-underline"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center text-ink">
              <NeedlecastMark className="h-7 w-7" />
            </span>
            <span className="font-sans text-[18px] font-bold tracking-[-0.03em] text-ink">
              Needlecast
            </span>
          </Link>
          <span className="hidden lg:inline-flex items-center px-1.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-subtle">
            v{process.env.NEXT_PUBLIC_APP_VERSION}
          </span>
        </div>

        {/* Center: Numbered architectural navigation rail */}
        <nav
          aria-label="Landing sections"
          className="hidden md:flex items-center gap-1"
        >
          {navLinks.map((item) => {
            const active = activeId === item.id;
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setActiveId(item.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] no-underline transition-colors whitespace-nowrap",
                  active
                    ? "rounded-full bg-surface text-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "font-mono text-[10px] tracking-[0.06em]",
                    active ? "text-accent" : "text-subtle",
                  )}
                >
                  {item.code}
                </span>
                <span>{item.label}</span>
              </a>
            );
          })}
          {githubUrl && (
            <a
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] text-muted no-underline hover:text-ink"
            >
              <span>GitHub</span>
              <ArrowUpRightIcon className="h-3.5 w-3.5" />
            </a>
          )}
        </nav>

        {/* Right: Quick scorer link, theme toggle, and primary dashboard CTA */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <Link
            href="/scoring"
            className="hidden xl:inline-flex h-9 items-center px-3 text-[13px] text-muted no-underline hover:text-ink"
          >
            Live scorer
          </Link>
          <ClerkAccount />
          <ThemeToggle />
          <ButtonLink
            href="/overview"
            variant="heroDark"
            size="sm"
            ticks
            className="hidden sm:inline-flex max-sm:!hidden h-9 !border-ink !bg-ink px-4 text-[13px] font-medium !text-canvas"
          >
            <span>Open dashboard</span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </ButtonLink>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-none bg-surface text-ink md:hidden"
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
              className="flex items-center gap-2.5 rounded-none border border-transparent px-3 py-2 text-sm text-muted hover:border-rule hover:bg-elevated hover:text-ink no-underline"
            >
              <span className="font-mono text-[11px] text-accent">{item.code}</span>
              <span>{item.label}</span>
            </a>
          ))}
          <Link
            href="/scoring"
            onClick={() => setDrawerOpen(false)}
            className="flex items-center gap-2.5 rounded-none border border-transparent px-3 py-2 text-sm text-muted hover:border-rule hover:bg-elevated hover:text-ink no-underline"
          >
            <span className="font-mono text-[11px] text-accent">05</span>
            <span>Live scorer</span>
          </Link>
          {githubUrl && (
            <a
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-none px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-ink no-underline"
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
