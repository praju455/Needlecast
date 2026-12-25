"""Check the score-file import used to add another benchmark to the dashboard."""

import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts/export_review_curves.py"
spec = importlib.util.spec_from_file_location("export_review_curves", SCRIPT)
curves = importlib.util.module_from_spec(spec)
spec.loader.exec_module(curves)

HEADER = "label,amount,xgboost,hybrid,xgboost_flag,hybrid_flag\n"
ROWS = "1,100,0.9,0.4,1,0\n0,5,0.8,0.3,1,0\n1,20,0.1,0.9,0,1\n0,7,0.0,0.1,0,0\n"


def test_score_files_become_budget_curves(tmp_path):
    path = tmp_path / "seed-42.csv"
    path.write_text(HEADER + ROWS)
    result = curves.export_scores("IEEE-CIS", [path], 4, 2)
    assert (result["budgets"], result["test_fraud"]) == ([0, 2, 4], 2)
    run = result["runs"][0]
    assert run["seed"] == 42
    assert run["xgboost"]["caught"] == [0, 1, 2]
    assert run["xgboost"]["missed_amount"] == [120.0, 20.0, 0.0]
    assert run["hybrid"]["caught"] == [0, 2, 2]
    assert (run["hybrid"]["frozen_reviews"], run["hybrid"]["frozen_caught"]) == (1, 1)


@pytest.mark.parametrize(
    ("content", "budget", "message"),
    [
        (HEADER.replace("hybrid,", "") + ROWS, 4, "columns"),
        (HEADER + ROWS.replace("1,100", "2,100"), 4, "only 0 and 1"),
        (HEADER + ROWS, 5, "exceeds"),
    ],
)
def test_invalid_score_files_are_rejected(tmp_path, content, budget, message):
    path = tmp_path / "seed-42.csv"
    path.write_text(content)
    with pytest.raises(ValueError, match=message):
        curves.export_scores("IEEE-CIS", [path], budget, 1)


def test_seeds_must_share_the_test_window(tmp_path):
    first, second = tmp_path / "seed-42.csv", tmp_path / "seed-43.csv"
    first.write_text(HEADER + ROWS)
    second.write_text(HEADER + ROWS.replace("1,100", "1,101"))
    with pytest.raises(ValueError, match="same test rows"):
        curves.export_scores("IEEE-CIS", [first, second], 4, 1)
