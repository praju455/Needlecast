"""Select an inclusive routing policy and apply its classical fallback."""

from collections.abc import Callable
from time import perf_counter
from typing import Literal, Self

import numpy as np
from numpy.typing import NDArray
from pydantic import model_validator

from needlecast_ml.cascade.ensemble import LogisticScore
from needlecast_ml.cascade.uncertain_band import in_uncertain_band
from needlecast_ml.evaluation.artifacts import Probability, Record


class Policy(Record):
    band: tuple[Probability, Probability] | None
    classical_threshold: Probability | None
    combined_threshold: Probability | None

    @model_validator(mode="after")
    def verify_band(self) -> Self:
        if self.band is not None and self.band[0] > self.band[1]:
            raise ValueError("The band must have ordered bounds.")
        if self.band is None and self.combined_threshold is not None:
            raise ValueError("A combined threshold requires a routing band.")
        return self

    def eligible(self, scores: NDArray[np.float64]) -> NDArray[np.bool_]:
        if self.band is None:
            return np.zeros(scores.shape, dtype=bool)
        return (scores >= self.band[0]) & (scores <= self.band[1])

    def apply(
        self, classical: NDArray[np.float64], combined: NDArray[np.float64]
    ) -> tuple[NDArray[np.float64], NDArray[np.bool_]]:
        """Use combined scores exactly where the band admits a finite result."""
        usable = self.eligible(classical) & np.isfinite(combined)
        return (
            np.where(usable, combined, classical),
            np.where(
                usable,
                combined >= _finite_or_inf(self.combined_threshold),
                classical >= _finite_or_inf(self.classical_threshold),
            ),
        )


def _finite_or_inf(threshold: float | None) -> float:
    return np.inf if threshold is None else threshold


class Decision(Record):
    score: Probability
    review: bool
    route: Literal["classical", "quantum", "fallback"]
    fallback_reason: Literal["timeout", "unavailable"] | None = None


def decide(
    policy: Policy,
    classical: float,
    raw_classical: float,
    combiner: LogisticScore,
    quantum_score: Callable[[], float | None],
    *,
    deadline_seconds: float,
) -> Decision:
    """Accept a quantum score within the time allowance, otherwise use the classical policy."""
    if not np.isfinite(deadline_seconds) or deadline_seconds <= 0:
        raise ValueError("The quantum deadline must be finite and positive.")
    fallback = Decision(
        score=classical,
        review=classical >= _finite_or_inf(policy.classical_threshold),
        route="classical",
    )
    if policy.band is None or not in_uncertain_band(classical, *policy.band):
        return fallback
    start = perf_counter()
    reason: Literal["timeout", "unavailable"]
    try:
        quantum = quantum_score()
    except TimeoutError:
        reason = "timeout"
    else:
        if perf_counter() - start > deadline_seconds:
            reason = "timeout"
        elif quantum is None or not 0 <= quantum <= 1:
            reason = "unavailable"
        else:
            score = float(combiner.scores([[raw_classical, quantum]])[0])
            return Decision(
                score=score,
                review=score >= _finite_or_inf(policy.combined_threshold),
                route="quantum",
            )
    return Decision(
        score=fallback.score, review=fallback.review, route="fallback", fallback_reason=reason
    )


def cost_threshold(
    labels: NDArray[np.uint8],
    scores: NDArray[np.float64],
    amounts: NDArray[np.float64],
    *,
    false_alert_cost: float,
    max_reviews: int,
    max_false_alerts: int,
) -> float | None:
    """Search every attainable review cut including no reviews, keeping ties intact."""
    if max_reviews < 0 or max_false_alerts < 0:
        raise ValueError("The remaining budget cannot be negative.")
    if len(scores) == 0 or max_reviews == 0:
        return None
    order = np.argsort(-scores, kind="stable")
    ordered = scores[order]
    reviews = np.flatnonzero(np.r_[ordered[1:] != ordered[:-1], True]) + 1
    false_alerts = np.cumsum(labels[order] == 0)[reviews - 1]
    valid = (reviews <= max_reviews) & (false_alerts <= max_false_alerts)
    saved = np.cumsum(np.where(labels[order] == 1, amounts[order], -false_alert_cost))
    candidate_rows = reviews[valid] - 1
    candidate_savings = saved[candidate_rows]
    if candidate_savings.size == 0 or np.max(candidate_savings) <= 0:
        return None
    return float(ordered[candidate_rows[np.argmax(candidate_savings)]])
