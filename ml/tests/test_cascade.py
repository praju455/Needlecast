"""Exercise routing, classical fallback, and tie-aware budgeted thresholds."""

import numpy as np
import pytest
from needlecast_ml.cascade.ensemble import LogisticScore
from needlecast_ml.cascade.policy import Policy, cost_threshold, decide
from needlecast_ml.cascade.search import select_policies


@pytest.mark.parametrize("score", [0.25, 0.75])
def test_inclusive_boundaries_and_missing_quantum_result(score):
    policy = Policy(band=(0.25, 0.75), classical_threshold=0.5, combined_threshold=0.5)
    combiner = LogisticScore(intercept=0, coefficients=[0, 1])
    scored = decide(policy, score, score, combiner, lambda: 0.8, deadline_seconds=1)
    assert scored.route == "quantum" and scored.review

    unavailable = decide(policy, score, score, combiner, lambda: None, deadline_seconds=1)
    assert unavailable.route == "fallback" and unavailable.fallback_reason == "unavailable"
    assert unavailable.review == (score >= 0.5)


def test_bypass_and_timeout_use_the_frozen_classical_threshold(monkeypatch):
    policy = Policy(band=(0.25, 0.75), classical_threshold=0.5, combined_threshold=0.9)
    combiner = LogisticScore(intercept=0, coefficients=[0, 1])

    def timeout():
        raise TimeoutError

    def unexpectedly_called():
        pytest.fail("Outside the band, quantum scoring must be bypassed.")

    bypass = decide(policy, 0.9, 0.9, combiner, unexpectedly_called, deadline_seconds=1)
    assert bypass.route == "classical" and bypass.review
    fallback = decide(policy, 0.6, 0.6, combiner, timeout, deadline_seconds=1)
    assert fallback.review and fallback.fallback_reason == "timeout"

    clock = iter((1.0, 1.25))
    monkeypatch.setattr("needlecast_ml.cascade.policy.perf_counter", lambda: next(clock))
    late = decide(policy, 0.6, 0.6, combiner, lambda: 0.1, deadline_seconds=0.02)
    assert late == fallback


def test_cost_search_skips_tied_scores_that_exceed_capacity():
    scores = np.array([0.9, 0.8, 0.8, 0.7])
    labels = np.array([1, 1, 0, 0], dtype=np.uint8)
    amounts = np.array([50.0, 100.0, 0.0, 0.0])
    for max_reviews, max_false in [(2, 1), (3, 0)]:
        assert (
            cost_threshold(
                labels,
                scores,
                amounts,
                false_alert_cost=35,
                max_reviews=max_reviews,
                max_false_alerts=max_false,
            )
            == 0.9
        )
    assert (
        cost_threshold(
            labels,
            scores,
            amounts,
            false_alert_cost=35,
            max_reviews=3,
            max_false_alerts=1,
        )
        == 0.8
    )


def test_policy_selection_honors_validation_limits():
    scores = np.linspace(0, 1, 2000)
    labels = np.zeros(len(scores), dtype=np.uint8)
    labels[[500, 1900, 1996, 1997, 1999]] = 1
    amounts = np.full(len(scores), 100.0)
    options, selected, challenger = select_policies(scores, scores, labels, amounts)
    assert len(options) == 5 and selected == options[0] and challenger is not None
    for option in options:
        _, flags = option.policy.apply(scores, scores)
        assert flags.sum() <= 4
        assert flags[labels == 0].sum() <= 1
        assert option.policy.eligible(scores).sum() <= int(len(scores) * option.budget)
