"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties, type PointerEvent } from "react";
import "@fontsource/instrument-serif/latin-400-italic.css";
import { NeedlecastMark } from "@/components/brand/mark";
import { CardFace, HeroWaves } from "@/components/landing/card-face";
import { landingEvidence, testSource, testTotals } from "@/content/landing-scenarios";
import { count, percent } from "@/lib/format";

const { cascade } = testTotals;
const { band } = landingEvidence;

/** Two halves of the headline. They meet behind the card and slide apart on scroll. */
const halves = [
  ["Every unsure", "transaction"],
  ["gets a second", "opinion"],
];

function Letters({ text, offset }: { text: string; offset: number }) {
  return (
    <span className="pg-line" aria-hidden="true">
      {text.split(" ").map((word, position) => (
        <span key={word} className="pg-word">
          {[...word].map((letter, index) => (
            <span key={index} className="pg-letter" style={{ "--i": offset + position * 4 + index } as CSSProperties}>{letter}</span>
          ))}
        </span>
      ))}
    </span>
  );
}

export function HeroSection() {
  const root = useRef<HTMLElement>(null);
  const slot = useRef<HTMLUListElement>(null);

  // --k runs from 0, with the halves joined behind the card, to 1, fully apart.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const section = root.current;
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      const split = travel > 0 ? Math.min(1, Math.max(0, (-rect.top / travel) * 1.5)) : 1;
      section.style.setProperty("--k", split.toFixed(4));
      if (slot.current) slot.current.dataset.arrived = String(split > 0.9);
    };
    const schedule = () => { frame ||= requestAnimationFrame(update); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  /** The card and score boxes lean towards the cursor. */
  function tilt(event: PointerEvent<HTMLElement>) {
    const section = event.currentTarget;
    section.style.setProperty("--mx", (event.clientX / window.innerWidth - 0.5).toFixed(3));
    section.style.setProperty("--my", (event.clientY / window.innerHeight - 0.5).toFixed(3));
  }

  return (
    <section id="top" ref={root} className="pg-hero" onPointerMove={tilt}>
      <div className="pg-hero-view">
        <HeroWaves />

        <div className="pg-hero-stage">
          <h1 className="pg-split" aria-label="Every unsure transaction gets a second opinion">
            {halves.map((lines, side) => (
              <span key={side} aria-hidden="true" className={side ? "pg-half-right" : "pg-half-left"}>
                {lines.map((line, index) => <Letters key={line} text={line} offset={side * 12 + index * 6} />)}
              </span>
            ))}
          </h1>

          <div className="pg-hero-card" aria-hidden="true">
            <CardFace />
          </div>

          <ul ref={slot} className="pg-widgets" aria-label={`Results on ${count.format(testTotals.payments)} held-out payments, ${testSource}`}>
            <li className="pg-w1">
              <small>Precision</small>
              <strong>{percent.format(cascade.precision)}</strong>
              <small>{cascade.tp} of {cascade.tp + cascade.fp} alerts were fraud</small>
            </li>
            <li className="pg-w2">
              <NeedlecastMark className="pg-badge" />
              <span><b>Second opinions</b><small>{(band.inside / testTotals.payments * 100).toFixed(2)}% of payments, simulated QSVM</small></span>
              <em>{count.format(band.inside)}</em>
            </li>
            <li className="pg-w3">
              <i aria-hidden="true" className="pg-badge pg-badge-amber">✓</i>
              <span><b>{cascade.tp} of {testTotals.frauds} frauds caught</b><small>{percent.format(cascade.recall)} recall</small></span>
            </li>
            <li className="pg-w4">
              <i aria-hidden="true" className="pg-badge pg-badge-yellow">!</i>
              <span><b>{cascade.fp} false alerts</b><small>In {count.format(cascade.fp + cascade.tn)} genuine payments</small></span>
            </li>
          </ul>
        </div>

        <div className="pg-hero-foot">
          <p>Fraud screening that asks twice when it is not sure. A research prototype on the ULB card benchmark.</p>
          <div>
            <Link href="/scoring" className="pg-cta">Score a transaction</Link>
            <Link href="/overview" className="pg-cta pg-cta-light">Open dashboard</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
