import { NeedlecastMark } from "@/components/brand/mark";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/ui/icons";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col justify-center px-4 py-16">
      <div className="nc-rail w-full max-w-2xl border border-rule bg-surface p-8 sm:p-12 nc-crosshair-row">
        <span className="nc-crosshair-tl" aria-hidden="true" />
        <span className="nc-crosshair-tr" aria-hidden="true" />
        <div className="mb-6 flex items-center gap-3 text-accent">
          <NeedlecastMark className="h-7 w-7" />
          <span className="nc-eyebrow">404 · Route unavailable</span>
        </div>
        <h1 className="font-sans text-3xl sm:text-4xl font-medium leading-[1.02] tracking-[-0.055em] text-ink mb-3">
          This route does not exist.
        </h1>
        <p className="text-muted mb-8 max-w-lg">
          Return to the Needlecast landing page or open the research workspace overview.
        </p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/" variant="primary" ticks>
            Landing page
            <ArrowRightIcon className="h-4 w-4" />
          </ButtonLink>
          <ButtonLink href="/overview" variant="secondary">
            Open dashboard
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
