"""Freeze cost-sensitive thresholds on validation under review and routing limits."""

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from needlecast_ml.cascade.cost_model import expected_cost
from needlecast_ml.cascade.policy import Policy, cost_threshold
from needlecast_ml.classical.baselines import COST_SCENARIOS

FPR_CAP = 0.001
REVIEW_CAP = 0.002
ROUTING_BUDGETS = (0.01, 0.025, 0.05, 0.10)
SELECTED_ROUTING_CAP = 0.05


@dataclass(frozen=True)
class Candidate:
    policy: Policy
    budget: float
    validation_cost: float
    validation_reviews: int
    validation_routes: int

    @property
    def rank(self) -> tuple[float, int, int]:
        return self.validation_cost, self.validation_routes, self.validation_reviews


def _bands(scores: NDArray[np.float64], anchor: float, count: int) -> list[tuple[float, float]]:
    ordered = np.sort(scores)
    position = int(np.searchsorted(ordered, anchor))
    starts = {
        min(max(position - offset, 0), len(ordered) - count) for offset in (0, count // 2, count)
    }
    return sorted({(float(ordered[i]), float(ordered[i + count - 1])) for i in starts})


def select_policies(
    classical: NDArray[np.float64],
    combined: NDArray[np.float64],
    labels: NDArray[np.uint8],
    amounts: NDArray[np.float64],
) -> tuple[list[Candidate], Candidate, Candidate | None]:
    """Evaluate the best band at each routing budget and choose one default on validation."""
    reference = COST_SCENARIOS["reference"]
    false_alert_cost = reference["review_fee"] + reference["friction"]
    max_reviews = int(len(labels) * REVIEW_CAP)
    max_false = int((labels == 0).sum() * FPR_CAP)
    baseline = Policy(
        band=None,
        classical_threshold=cost_threshold(
            labels,
            classical,
            amounts,
            false_alert_cost=false_alert_cost,
            max_reviews=max_reviews,
            max_false_alerts=max_false,
        ),
        combined_threshold=None,
    )
    _, baseline_flags = baseline.apply(classical, combined)
    options = [
        Candidate(
            baseline,
            0.0,
            expected_cost(labels, baseline_flags, amounts, **reference),
            int(baseline_flags.sum()),
            0,
        )
    ]
    anchor = baseline.classical_threshold
    if anchor is None:
        anchor = float(np.quantile(classical, 1 - REVIEW_CAP))
    for budget in ROUTING_BUDGETS:
        count = int(len(labels) * budget)
        bands = []
        for band in _bands(classical, anchor, count) if count else ():
            template = Policy(
                band=band, classical_threshold=baseline.classical_threshold, combined_threshold=None
            )
            routed = template.eligible(classical)
            routes = int(routed.sum())
            if routes > count:
                continue
            bypass = baseline_flags & ~routed
            threshold = cost_threshold(
                labels[routed],
                combined[routed],
                amounts[routed],
                false_alert_cost=false_alert_cost,
                max_reviews=max_reviews - int(bypass.sum()),
                max_false_alerts=max_false - int((bypass & (labels == 0)).sum()),
            )
            policy = Policy(
                band=band,
                classical_threshold=template.classical_threshold,
                combined_threshold=threshold,
            )
            _, flags = policy.apply(classical, combined)
            bands.append(
                Candidate(
                    policy,
                    budget,
                    expected_cost(labels, flags, amounts, **reference),
                    int(flags.sum()),
                    routes,
                )
            )
        if bands:
            options.append(min(bands, key=lambda candidate: candidate.rank))
    routed_candidates = [
        candidate for candidate in options[1:] if candidate.budget <= SELECTED_ROUTING_CAP
    ]
    challenger = min(routed_candidates, key=lambda candidate: candidate.rank, default=None)
    incumbent = min((options[0], *routed_candidates), key=lambda candidate: candidate.rank)
    return options, incumbent, challenger
