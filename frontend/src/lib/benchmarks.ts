import ulb from "@/content/review-curves-ulb.json";
import ieee from "@/content/review-curves-ieee.json";

export type PolicyCurve = {
  average_precision: number;
  frozen_reviews: number;
  frozen_caught: number;
  caught: number[];
  missed_amount: number[];
};
export type ReviewCurves = {
  dataset: string;
  test_transactions: number;
  test_fraud: number;
  budgets: number[];
  runs: { seed: number; xgboost: PolicyCurve; hybrid: PolicyCurve }[];
};
export type DatasetId = "ulb" | "ieee";

/** Null means training has not produced held-out results yet. */
export const benchmarks: Record<DatasetId, { label: string; curves: ReviewCurves | null }> = {
  ulb: { label: "ULB", curves: ulb },
  ieee: { label: "IEEE-CIS", curves: ieee as ReviewCurves | null },
};

export function atBudget(curves: ReviewCurves, policy: PolicyCurve, index: number, falseAlertCost: number) {
  const reviews = curves.budgets[index];
  const caught = policy.caught[index];
  const falseAlerts = reviews - caught;
  return {
    reviews,
    caught,
    missed: curves.test_fraud - caught,
    falseAlerts,
    precision: reviews ? caught / reviews : null,
    cost: policy.missed_amount[index] + falseAlerts * falseAlertCost,
  };
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function summarizeBenchmark(curves: ReviewCurves) {
  const of = (key: "xgboost" | "hybrid") => ({
    averagePrecision: mean(curves.runs.map((run) => run[key].average_precision)),
    caught: mean(curves.runs.map((run) => run[key].frozen_caught)),
    reviews: mean(curves.runs.map((run) => run[key].frozen_reviews)),
  });
  return { xgboost: of("xgboost"), hybrid: of("hybrid") };
}
