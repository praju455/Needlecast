import type { Metadata } from "next";
import { Instrument_Serif, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { ClerkSession } from "@/components/auth/clerk";
import { themeInitScript } from "@/lib/theme";
import "./globals.css";

// The same three faces SvaraSentry uses.
const sans = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono" });
const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000"),
  title: {
    default: "Needlecast — Hybrid Classical and Quantum Fraud Detection",
    template: "%s | Needlecast",
  },
  description:
    "Give uncertain transactions a second opinion. Needlecast screens transactions with XGBoost and selectively re-scores borderline cases with a simulated QSVM.",
  openGraph: {
    type: "website",
    siteName: "Needlecast",
    title: "Needlecast — Hybrid Classical and Quantum Fraud Detection",
    description:
      "Honest, measured benchmark of selective quantum re-scoring on the ULB credit card fraud dataset.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Needlecast — Hybrid Classical and Quantum Fraud Detection",
    description:
      "XGBoost screens every transaction; a QSVM simulator re-scores the uncertainty band under a bounded cost policy.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <ClerkSession>{children}</ClerkSession>
      </body>
    </html>
  );
}
