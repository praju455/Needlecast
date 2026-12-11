"use client";

import { NeedlecastMark } from "@/components/brand/mark";
import { Button, ButtonLink } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col justify-center px-4 py-16">
      <div className="nc-rail w-full max-w-2xl border border-rule bg-surface p-8 sm:p-12">
        <div className="mb-5 flex items-center gap-3 text-danger">
          <NeedlecastMark className="h-6 w-6" />
          <span className="nc-eyebrow">Workspace render error</span>
        </div>
        <h1 className="font-sans text-3xl font-medium leading-[1.02] tracking-[-0.055em] text-ink mb-3">Something interrupted this view.</h1>
        <p className="text-muted mb-4">{error.message || "An unexpected client error occurred."}</p>
        {error.digest && (
          <p className="font-mono text-xs text-subtle mb-6">Reference ID: {error.digest}</p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" ticks onClick={reset}>
            Try again
          </Button>
          <ButtonLink href="/overview" variant="secondary">
            Dashboard overview
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
