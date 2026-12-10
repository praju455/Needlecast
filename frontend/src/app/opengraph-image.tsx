import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Needlecast — Hybrid classical and quantum fraud detection research workspace";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          background: "linear-gradient(155deg, #05080b 0%, #071b1e 55%, #0d4b44 100%)",
          color: "#edf4f5",
          fontFamily: "sans-serif",
          border: "1px solid #1b2830",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px", fontSize: 28, fontWeight: 700 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 6,
              border: "1px solid rgba(45, 212, 191, 0.45)",
              background: "rgba(45, 212, 191, 0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#2dd4bf",
              fontFamily: "monospace",
            }}
          >
            N
          </div>
          <span>Needlecast</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "920px" }}>
          <div style={{ fontSize: 18, letterSpacing: "0.18em", textTransform: "uppercase", color: "#2dd4bf", fontFamily: "monospace" }}>
            Hybrid Fraud Detection Benchmark
          </div>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.08 }}>
            Give uncertain transactions a second opinion.
          </div>
          <div style={{ fontSize: 24, color: "#93aab1", lineHeight: 1.4 }}>
            XGBoost screens every case. A QSVM simulator re-scores the uncertainty band under a bounded cost policy.
          </div>
        </div>
        <div style={{ display: "flex", gap: "24px", fontSize: 18, color: "#93aab1", fontFamily: "monospace" }}>
          <span>ULB Benchmark</span>
          <span>•</span>
          <span>Chronological Splits</span>
          <span>•</span>
          <span>Simulator-First</span>
        </div>
      </div>
    ),
    size,
  );
}
