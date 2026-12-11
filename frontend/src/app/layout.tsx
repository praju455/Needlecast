import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSerif } from "geist/font/serif";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import { themeInitScript } from "@/lib/theme";
import "./globals.css";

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
    <html lang="en" className={`${GeistMono.variable} ${GeistSerif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased">{children}</body>
    </html>
  );
}
