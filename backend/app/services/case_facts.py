"""Turn model scores into checked statements, rule-based verdicts, and batch totals."""

import re
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from backend.app.schemas.assistant import Action, Driver, ScoredItem, SummaryResponse

NEAR_THRESHOLD = 0.05
MISSING = (
    "V1–V28 are anonymized, so their real-world meaning is unknown. "
    "Merchant, location, and device details are not in this dataset."
)
NEXT_STEPS: dict[tuple[str, Action], str] = {
    ("review", "likely_fraud"): "Contact the cardholder before confirming fraud.",
    ("review", "needs_checks"): "Verify the payment with the cardholder and record the answer.",
    ("review", "likely_legitimate"): "Check the analyst note, then record the decision.",
    ("clear", "needs_checks"): "Look at this one if there is review time left.",
    ("clear", "likely_legitimate"): "No action needed.",
}
FEATURE = re.compile(r"\bV\d{1,2}\b")
NUMBER = re.compile(r"(?<![\w.])\d[\d,]*(?:\.\d+)?")
OUTSIDE_DATA = re.compile(
    r"\b(merchants?|locations?|countr(?:y|ies)|cit(?:y|ies)|devices?|ip address(?:es)?|stolen|"
    r"purchase history|spending habits?|time of day)\b",
    re.IGNORECASE,
)


def percent(value: float, digits: int = 1) -> str:
    return "under 0.1%" if 0 < value < 0.001 else f"{value * 100:.{digits}f}%"


def percent_pair(first: float, second: float) -> tuple[str, str]:
    """Add decimals until two different values no longer print as the same percentage."""
    for digits in (1, 2, 3):
        pair = percent(first, digits), percent(second, digits)
        if pair[0] != pair[1]:
            break
    return pair


def joined(names: Sequence[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def is_near(item: ScoredItem) -> bool:
    result = item.result
    return (
        result.threshold is not None
        and abs(result.final_score - result.threshold) <= NEAR_THRESHOLD
    )


def is_changed(item: ScoredItem) -> bool:
    result = item.result
    return result.classical_decision is not None and result.classical_decision != result.decision


def raising(item: ScoredItem) -> list[str]:
    ranked = sorted(item.result.evidence.shap, key=lambda entry: -entry.margin_contribution)
    # Names come from the browser, so accept only the published feature names.
    return [
        entry.feature
        for entry in ranked
        if entry.margin_contribution > 0 and re.fullmatch(r"V\d{1,2}|Amount", entry.feature)
    ][:3]


@dataclass(frozen=True)
class Facts:
    evidence: dict[str, str]
    action: Action
    allowed: tuple[Action, ...]
    summary: str
    next_step: str


def case_facts(item: ScoredItem) -> Facts:
    result = item.result
    review = result.decision == "review"
    evidence: dict[str, str] = {}
    if result.threshold is None:
        evidence["score"] = (
            f"The final score is {percent(result.final_score)}. "
            "This policy sends no transactions to review on this route."
        )
    else:
        score, threshold = percent_pair(result.final_score, result.threshold)
        side = "below" if not review else "above" if score != threshold else "at"
        evidence["score"] = f"The final score is {score}, {side} the {threshold} review threshold."
        if is_near(item):
            evidence["near"] = "The score is close to the threshold, so this is a borderline case."

    classical = percent(result.classical.score)
    if result.route == "quantum_rescored" and result.quantum is not None:
        evidence["route"] = (
            f"XGBoost scored {classical}, which is in the uncertain range, "
            f"so the QSVM gave a second opinion of {percent(result.quantum.score)}."
        )
    elif result.route == "classical_fallback":
        problem = "timed out" if result.fallback_reason == "quantum_timeout" else "was unavailable"
        evidence["route"] = (
            f"XGBoost scored {classical}. The QSVM {problem}, so XGBoost's decision was used."
        )
    else:
        evidence["route"] = f"XGBoost scored {classical} and decided without the QSVM."

    changed = is_changed(item)
    if changed:
        before, after = (
            ("cleared it", "sent it to review") if review else ("flagged it", "cleared it")
        )
        evidence["changed"] = (
            f"XGBoost alone would have {before}. After the second opinion, the hybrid {after}."
        )
    elif result.route == "quantum_rescored":
        evidence["changed"] = "The second opinion did not change XGBoost's decision."

    drivers = raising(item)
    if drivers:
        verb = "were the inputs that" if len(drivers) > 1 else "was the input that"
        evidence["drivers"] = f"{joined(drivers)} {verb} raised the XGBoost score most."
    elif result.evidence.shap:
        evidence["drivers"] = "None of the strongest inputs raised the XGBoost score."
    if result.evidence.support_similarities:
        evidence["match"] = (
            "The nearest QSVM training reference is "
            f"{percent(max(result.evidence.support_similarities))} similar. "
            "This does not show whether that reference was fraud."
        )
    if item.notes.strip():
        evidence["note"] = f"Analyst note: {item.notes.strip()[:300]}"

    doubtful = is_near(item) or changed or result.route == "classical_fallback"
    action: Action = (
        "needs_checks" if doubtful else "likely_fraud" if review else "likely_legitimate"
    )
    # Without an analyst note, the language model may only match the rules or be more cautious.
    allowed: tuple[Action, ...] = (
        ("likely_fraud", "needs_checks", "likely_legitimate")
        if item.notes.strip()
        else tuple(dict.fromkeys((action, "needs_checks")))
    )
    opening = "Flagged for review." if review else "Cleared."
    parts = [opening, evidence["score"]]
    if changed or result.route == "classical_fallback":
        parts.append(evidence["changed"] if changed else evidence["route"])
    elif review and drivers:
        parts.append(evidence["drivers"])
    return Facts(evidence, action, allowed, " ".join(parts), NEXT_STEPS[(result.decision, action)])


def numbers(text: str) -> list[str]:
    return [match.rstrip(",") for match in NUMBER.findall(text)]


def unsupported_numbers(text: str, sources: Iterable[str], refs: Iterable[str] = ()) -> list[str]:
    """Return figures in the text that no source contains, allowing for rounding."""
    known = {float(value.replace(",", "")) for source in sources for value in numbers(source)}
    for ref in sorted(refs, key=len, reverse=True):
        text = text.replace(ref, " ")
    text = re.sub(r"(?m)^\s*\d+[.)]\s", " ", text)  # Numbered-list markers are not figures.
    missing = []
    for value in numbers(text):
        digits = len(value.partition(".")[2])
        if not any(round(number, digits) == float(value.replace(",", "")) for number in known):
            missing.append(value)
    return list(dict.fromkeys(missing))


def is_grounded(text: str, sources: Sequence[str], refs: Iterable[str] = ()) -> bool:
    """Reject wording that cites figures, inputs, or context missing from its sources."""
    support = " ".join(sources)
    return (
        not unsupported_numbers(text, sources, refs)
        and set(FEATURE.findall(text)) <= set(FEATURE.findall(support))
        and {match.lower() for match in OUTSIDE_DATA.findall(text)}
        <= {match.lower() for match in OUTSIDE_DATA.findall(support)}
    )


def batch_summary(items: Sequence[ScoredItem]) -> SummaryResponse:
    flagged = [item for item in items if item.result.decision == "review"]
    changed = [
        item for item in items if item.result.route == "quantum_rescored" and is_changed(item)
    ]
    near = sorted(
        (item for item in items if item.result.decision == "clear" and is_near(item)),
        key=lambda item: abs(item.result.final_score - (item.result.threshold or 0)),
    )
    first = sorted(flagged, key=lambda item: -item.result.final_score)[:3]
    drivers = Counter(name for item in flagged for name in raising(item)).most_common(3)
    rescored = sum(item.result.route == "quantum_rescored" for item in items)
    fallbacks = sum(item.result.route == "classical_fallback" for item in items)

    raised = sum(item.result.decision == "review" for item in changed)
    parts = [
        f"{len(items)} transactions scored: {len(items) - len(flagged)} cleared "
        f"and {len(flagged)} flagged.",
        f"Of all {len(items)}, {rescored} got a QSVM second opinion.",
        f"The QSVM moved {raised} from cleared to flagged and "
        f"{len(changed) - raised} from flagged to cleared.",
    ]
    if fallbacks:
        parts.append(f"{fallbacks} used XGBoost's decision after a QSVM failure.")
    if first:
        parts.append(f"Review {joined([item.ref for item in first])} first (highest scores).")
    if drivers:
        parts.append(
            f"{joined([name for name, _ in drivers])} most often raised the flagged scores."
        )
    if near:
        closest = joined([item.ref for item in near[:3]])
        parts.append(
            f"{len(near)} cleared transactions were close to the threshold. Closest: {closest}."
        )
    return SummaryResponse(
        source="rules",
        overview=" ".join(parts),
        scored=len(items),
        flagged=len(flagged),
        cleared=len(items) - len(flagged),
        quantum_rescored=rescored,
        quantum_changed=len(changed),
        fallbacks=fallbacks,
        review_first=[item.ref for item in first],
        near_threshold=[item.ref for item in near[:5]],
        near_threshold_total=len(near),
        drivers=[Driver(feature=name, cases=total) for name, total in drivers],
    )
