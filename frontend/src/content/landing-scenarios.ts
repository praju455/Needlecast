/**
 * Synthetic transaction scenarios for the landing-page card-swap stack.
 *
 * IMPORTANT: Every scenario here has `illustrative: true`. These values are
 * crafted solely to illustrate Needlecast's three routing paths
 * (`classical_only`, `quantum_rescored`, `classical_fallback`) and are NOT
 * measured benchmark outputs.
 */

export type RouteCode = "classical_only" | "quantum_rescored" | "classical_fallback";
export type DecisionCode = "clear" | "review";

export interface TransactionScenario {
  id: string;
  illustrative: true;
  title: string;
  summary: string;
  cardLast4: string;
  cardholder: string;
  amountInr: number;
  merchantCategory: string;
  timestamp: string;
  classicalScore: number;
  bandLow: number;
  bandHigh: number;
  bandStatus: string;
  quantumScore: number | null;
  quantumStatus: string;
  threshold: number | null;
  decision: DecisionCode;
  route: RouteCode;
  fallbackReason?: string;
  canRunLive?: boolean;
  tone: "clear" | "borderline" | "high" | "fallback" | "boundary";
}

export const LANDING_SCENARIOS: readonly TransactionScenario[] = [
  {
    id: "clear-classical",
    illustrative: true,
    title: "Clear, classical only",
    summary: "Low classical risk score sits outside the uncertainty band; quantum re-scoring is skipped.",
    cardLast4: "4821",
    cardholder: "SYNTHETIC CARDHOLDER",
    amountInr: 1480,
    merchantCategory: "Groceries & Retail",
    timestamp: "14:08:12 IST",
    classicalScore: 0.08,
    bandLow: 0.35,
    bandHigh: 0.72,
    bandStatus: "Below band (0.35–0.72)",
    quantumScore: null,
    quantumStatus: "Skipped",
    threshold: 0.62,
    decision: "clear",
    route: "classical_only",
    tone: "clear",
  },
  {
    id: "borderline-quantum",
    illustrative: true,
    title: "Borderline, quantum second opinion",
    summary: "Classical score lands inside the uncertainty band, so the QSVM simulator supplies a second score.",
    cardLast4: "9047",
    cardholder: "SYNTHETIC CARDHOLDER",
    amountInr: 18450,
    merchantCategory: "Cross-border Electronics",
    timestamp: "14:09:44 IST",
    classicalScore: 0.54,
    bandLow: 0.35,
    bandHigh: 0.72,
    bandStatus: "Inside band (0.35–0.72)",
    quantumScore: 0.78,
    quantumStatus: "78.0%",
    threshold: 0.62,
    decision: "review",
    route: "quantum_rescored",
    canRunLive: true,
    tone: "borderline",
  },
  {
    id: "high-risk-classical",
    illustrative: true,
    title: "High-risk pattern, classical only",
    summary: "Strong classical fraud signal exceeds the band ceiling and routes straight to analyst review.",
    cardLast4: "3164",
    cardholder: "SYNTHETIC CARDHOLDER",
    amountInr: 64200,
    merchantCategory: "Digital Wire Transfer",
    timestamp: "14:11:03 IST",
    classicalScore: 0.94,
    bandLow: 0.35,
    bandHigh: 0.72,
    bandStatus: "Above band (0.35–0.72)",
    quantumScore: null,
    quantumStatus: "Skipped",
    threshold: 0.62,
    decision: "review",
    route: "classical_only",
    tone: "high",
  },
  {
    id: "timeout-fallback",
    illustrative: true,
    title: "Quantum timeout, classical fallback",
    summary: "Eligible for re-scoring, but the quantum budget expires; fallback returns the classical policy decision.",
    cardLast4: "7512",
    cardholder: "SYNTHETIC CARDHOLDER",
    amountInr: 9720,
    merchantCategory: "Travel & Ticketing",
    timestamp: "14:12:29 IST",
    classicalScore: 0.51,
    bandLow: 0.35,
    bandHigh: 0.72,
    bandStatus: "Inside band (0.35–0.72)",
    quantumScore: null,
    quantumStatus: "Timed out",
    threshold: 0.62,
    decision: "clear",
    route: "classical_fallback",
    fallbackReason: "quantum_timeout",
    tone: "fallback",
  },
  {
    id: "boundary-inclusive",
    illustrative: true,
    title: "Boundary case (inclusive edge)",
    summary: "Classical score lands at exactly 0.35, demonstrating the inclusive lower edge of the routing band.",
    cardLast4: "6209",
    cardholder: "SYNTHETIC CARDHOLDER",
    amountInr: 5340,
    merchantCategory: "Utility & Telecom",
    timestamp: "14:14:07 IST",
    classicalScore: 0.35,
    bandLow: 0.35,
    bandHigh: 0.72,
    bandStatus: "At lower edge (0.35)",
    quantumScore: 0.41,
    quantumStatus: "41.0%",
    threshold: 0.62,
    decision: "clear",
    route: "quantum_rescored",
    tone: "boundary",
  },
] as const;

export const ROUTE_LABELS: Record<RouteCode, string> = {
  classical_only: "Classical only",
  quantum_rescored: "Quantum re-scored",
  classical_fallback: "Classical fallback",
};
