"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/utils";
import { applyTheme, readDomTheme, THEME_EVENT, type ThemeMode } from "@/lib/theme";

function subscribeTheme(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    observer.disconnect();
    window.removeEventListener(THEME_EVENT, callback);
  };
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribeTheme, readDomTheme, () => "light");
}

export function ThemeToggle({
  className,
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  const theme = useThemeMode();
  const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => applyTheme(nextTheme)}
      aria-label={`Switch to ${nextTheme} theme`}
      title={`Switch to ${nextTheme} theme`}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-xs border px-2.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors",
        inverted
          ? "border-white/20 bg-white/5 text-[#edf4f5] hover:border-accent/60 hover:bg-white/10"
          : "border-rule-strong bg-surface text-ink hover:border-accent hover:bg-elevated",
        className,
      )}
    >
      {theme === "dark" ? (
        <SunIcon className="h-3.5 w-3.5 text-accent" />
      ) : (
        <MoonIcon className="h-3.5 w-3.5 text-accent" />
      )}
      <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
    </button>
  );
}
