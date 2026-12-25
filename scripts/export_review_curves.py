"""Export aggregate review-budget curves for the dashboard simulator.

`ulb` replays the saved ULB bundles. `scores` converts held-out predictions from another
benchmark, such as IEEE-CIS, using one CSV per seed with the columns
label, amount, xgboost, hybrid, xgboost_flag and hybrid_flag in chronological order.
"""

import argparse
import csv
import json
import re
from pathlib import Path

import numpy as np
from needlecast_ml.evaluation.metrics import decision_metrics

COLUMNS = ("label", "amount", "xgboost", "hybrid", "xgboost_flag", "hybrid_flag")


def curve(labels: np.ndarray, amounts: np.ndarray, scores: np.ndarray, budgets: list[int]) -> dict:
    """Count fraud caught and fraud value missed in the top-ranked rows at each budget."""
    order = np.argsort(-scores, kind="stable")
    fraud = labels[order] == 1
    caught = np.concatenate(([0], np.cumsum(fraud)))
    saved = np.concatenate(([0.0], np.cumsum(np.where(fraud, amounts[order], 0.0))))
    exposure = float(amounts[labels == 1].sum())
    return {
        "caught": [int(caught[n]) for n in budgets],
        "missed_amount": [round(max(exposure - float(saved[n]), 0.0), 2) for n in budgets],
    }


def policy(labels, amounts, scores, flags, budgets) -> dict:
    metrics = decision_metrics(labels, scores, flags)
    return {
        "average_precision": round(float(metrics["average_precision"]), 6),
        "frozen_reviews": metrics["alerts"],
        "frozen_caught": metrics["true_positives"],
        **curve(labels, amounts, scores, budgets),
    }


def seed_run(seed, labels, amounts, classical, hybrid, classical_flags, hybrid_flags, budgets):
    return {
        "seed": seed,
        "xgboost": policy(labels, amounts, classical, classical_flags, budgets),
        "hybrid": policy(labels, amounts, hybrid, hybrid_flags, budgets),
    }


def report(dataset: str, labels: np.ndarray, budgets: list[int], runs: list[dict]) -> dict:
    return {
        "dataset": dataset,
        "test_transactions": len(labels),
        "test_fraud": int(labels.sum()),
        "budgets": budgets,
        "runs": runs,
    }


def export_ulb(csv_path: Path, manifest: Path, bundle_dir: Path, maximum: int, step: int) -> dict:
    from compare_ulb_review_workload import replay_policies

    replays, _, _ = replay_policies(csv_path, manifest, bundle_dir)
    budgets = list(range(0, maximum + 1, step))
    runs = [
        seed_run(
            run.seed,
            run.labels,
            run.amounts,
            run.classical,
            run.hybrid,
            run.classical_flags,
            run.hybrid_flags,
            budgets,
        )
        for run in replays
    ]
    return report("ULB", replays[0].labels, budgets, runs)


def read_scores(path: Path) -> dict[str, np.ndarray]:
    with path.open(newline="") as source:
        rows = list(csv.DictReader(source))
    if not rows or any(name not in rows[0] for name in COLUMNS):
        raise ValueError(f"{path} needs rows and the columns {', '.join(COLUMNS)}.")
    values = {name: np.array([float(row[name]) for row in rows]) for name in COLUMNS}
    if not all(np.isfinite(column).all() for column in values.values()):
        raise ValueError(f"{path} contains missing or non-finite values.")
    for name in ("label", "xgboost_flag", "hybrid_flag"):
        if not np.isin(values[name], (0, 1)).all():
            raise ValueError(f"{path} column {name} must contain only 0 and 1.")
    if values["label"].sum() == 0 or (values["amount"] < 0).any():
        raise ValueError(f"{path} needs at least one fraud and nonnegative amounts.")
    return values


def export_scores(dataset: str, paths: list[Path], maximum: int, step: int) -> dict:
    budgets = list(range(0, maximum + 1, step))
    runs, reference = [], None
    for path in paths:
        match = re.search(r"seed-?(\d+)", path.stem)
        if not match:
            raise ValueError(f"Name {path} with its seed, for example seed-42.csv.")
        data = read_scores(path)
        if reference is None:
            reference = data
        if any(not np.array_equal(data[k], reference[k]) for k in ("label", "amount")):
            raise ValueError("Every seed must score the same test rows in the same order.")
        if maximum > len(data["label"]):
            raise ValueError("The maximum budget exceeds the test window.")
        runs.append(
            seed_run(
                int(match[1]),
                data["label"].astype(int),
                data["amount"],
                data["xgboost"],
                data["hybrid"],
                data["xgboost_flag"] == 1,
                data["hybrid_flag"] == 1,
                budgets,
            )
        )
    if reference is None:
        raise ValueError("Provide at least one score file.")
    return report(dataset, reference["label"].astype(int), budgets, runs)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    ulb = commands.add_parser("ulb", help="Replay the saved ULB bundles")
    ulb.add_argument("csv", type=Path)
    ulb.add_argument("manifest", type=Path)
    ulb.add_argument("bundle_dir", type=Path)
    scores = commands.add_parser("scores", help="Convert held-out score files")
    scores.add_argument("dataset", help="Display name, for example IEEE-CIS")
    scores.add_argument("files", type=Path, nargs="+")
    for command in (ulb, scores):
        command.add_argument("--max-budget", type=int, default=200)
        command.add_argument("--step", type=int, default=1)
        command.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.step < 1 or args.max_budget < args.step:
        parser.error("Use a positive step no larger than the maximum budget.")
    result = (
        export_ulb(args.csv, args.manifest, args.bundle_dir, args.max_budget, args.step)
        if args.command == "ulb"
        else export_scores(args.dataset, args.files, args.max_budget, args.step)
    )
    args.output.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
