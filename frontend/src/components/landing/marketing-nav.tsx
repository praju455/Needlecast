"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { NeedlecastMark } from "@/components/brand/mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/dialog";
import { ArrowRightIcon, ArrowUpRightIcon, MenuIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/utils";

const navLinks = [
  { id: "problem", href: "#problem", code: "01", label: "Problem" },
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
        "sticky top-0 z-40 border-b text-[#ffffff] transition-colors duration-200 backdrop-blur-xl",
        scrolled
          ? "border-white/15 bg-[#05060a]/92 shadow-[0_8px_30px_rgba(5,6,10,0.45)]"
          : "border-white/10 bg-[#05060a]/78",
      )}
    >
      {/* Top cobalt hairline accent */}
      <div
        aria-hidden="true"
        className="h-px w-full bg-gradient-to-r from-transparent via-[#6b8eff]/65 to-transparent"
      />

      <div className="mx-auto flex h-16 max-w-[1220px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Left: Brand anchor + version tag */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 text-[#ffffff] no-underline"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-none border border-[#6b8eff]/45 bg-[#1745f0]/20 text-[#8ca8ff] shadow-[0_0_16px_rgba(23,69,240,0.28)] transition-colors group-hover:border-[#8ca8ff] group-hover:bg-[#1745f0]/35">
              <NeedlecastMark className="h-4.5 w-4.5" />
            </span>
            <span className="font-sans text-[15px] font-semibold tracking-[-0.02em] text-[#ffffff]">
              Needlecast
            </span>
          </Link>
          <span className="hidden lg:inline-flex items-center border border-white/12 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-[#b4b8c8]">
            v{process.env.NEXT_PUBLIC_APP_VERSION}
          </span>
        </div>

        {/* Center: Numbered architectural navigation rail */}
        <nav
          aria-label="Landing sections"
          className="hidden md:flex items-center gap-1 border border-white/12 bg-[#0b0c0e]/90 p-1"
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
                    ? "bg-white/[0.1] text-[#ffffff]"
                    : "text-[#c2c6d6] hover:bg-white/[0.05] hover:text-[#ffffff]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "font-mono text-[10px] tracking-[0.06em]",
                    active ? "text-[#8ca8ff]" : "text-[#8e93a6]",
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
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[13px] text-[#c2c6d6] no-underline transition-colors hover:bg-white/[0.05] hover:text-[#ffffff]"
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
            className="hidden xl:inline-flex h-9 items-center border border-white/14 bg-white/[0.03] px-3 font-mono text-[11px] uppercase tracking-[0.1em] text-[#d6daea] no-underline transition-colors hover:border-[#8ca8ff]/60 hover:text-[#ffffff]"
          >
            Live scorer
          </Link>
          <ThemeToggle inverted />
          <ButtonLink
            href="/overview"
            variant="heroLight"
            size="sm"
            ticks
            className="hidden sm:inline-flex h-9 px-3.5 text-[13px] font-medium"
          >
            <span>Open dashboard</span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </ButtonLink>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-none border border-white/15 bg-white/5 text-[#ffffff] md:hidden"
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
