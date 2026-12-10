import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MarketingNav } from "@/components/landing/marketing-nav";

export const metadata: Metadata = {
  title: "Needlecast — Give uncertain transactions a second opinion",
  description:
    "Hybrid classical and quantum credit-card fraud detection benchmark on the ULB dataset. XGBoost screens every transaction; a QSVM simulator re-scores the uncertainty band.",
  alternates: { canonical: "/" },
};

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="nc-landing-canvas min-h-screen flex flex-col text-ink">
      <a className="skip" href="#landing-content">
        Skip to content
      </a>
      <MarketingNav />
      <main id="landing-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
    </div>
  );
}
