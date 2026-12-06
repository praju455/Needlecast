import csv
import hashlib
import json

import pytest
from needlecast_ml.cli import app
from needlecast_ml.data.loaders import ULB_COLUMNS, load_ulb
from needlecast_ml.data.manifest import freeze_ulb_splits, load_frozen_ulb
from typer.testing import CliRunner


@pytest.fixture
def ulb_csv(tmp_path):
    path = tmp_path / "creditcard.csv"
    with path.open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(ULB_COLUMNS)
        # Reverse time order and put the 60% and 80% cutoffs inside a tie.
        for timestamp in reversed(range(5)):
            for label in (0, 0, 1):
                writer.writerow([timestamp, *range(1, 29), 42, label])
        writer.writerow([0, *range(1, 29), 42, 0])
    return path


def test_ulb_cli_freezes_source_rows_and_reports_prevalence(ulb_csv, tmp_path):
    output = tmp_path / "artifacts" / "splits.json"
    checksum = hashlib.sha256(ulb_csv.read_bytes()).hexdigest()
    command = ["prepare-ulb", str(ulb_csv), "--version", "fixture", "--output", str(output)]
    args = [*command, "--expected-sha256", checksum]
    runner = CliRunner()
    result = runner.invoke(app, args)
    assert result.exit_code == 0, result.output
    assert "31.250%" in result.output

    frozen = output.read_bytes()
    manifest = json.loads(frozen)
    ids = manifest["row_ids"]
    assert sorted(ids["train"] + ids["validation"] + ids["test"]) == list(range(16))
    assert ids["train"] == [12, 13, 14, 15, 9, 10, 11]
    assert ids["validation"] == [6, 7, 8]
    assert ids["test"] == [3, 4, 5, 0, 1, 2]
    assert manifest["dataset"]["sha256"] == checksum
    assert manifest["report"]["all"]["fraud_transactions"] == 5
    assert manifest["report"]["test"] == {
        "transactions": 6,
        "fraud_transactions": 2,
        "fraud_rate": 1 / 3,
        "start_seconds": 3,
        "end_seconds": 4,
    }

    assert runner.invoke(app, args).exit_code == 0
    assert output.read_bytes() == frozen
    assert runner.invoke(app, [*command, "--expected-sha256", "0" * 64]).exit_code == 1
    conflicting = args.copy()
    conflicting[3] = "different"
    rejected = runner.invoke(app, conflicting)
    assert rejected.exit_code == 1 and "different manifest already exists" in rejected.output
    assert output.read_bytes() == frozen


@pytest.mark.parametrize(
    ("record", "message"),
    [
        (["0"] * 30, "expected 31 values"),
        ([""] + ["0"] * 30, "must be numeric"),
        (["nan"] + ["0"] * 30, "only finite values"),
        (["0"] * 30 + ["0.5"], "Class must be binary"),
        (["-1"] + ["0"] * 30, "must be nonnegative"),
    ],
)
def test_ulb_rejects_malformed_records(tmp_path, record, message):
    path = tmp_path / "creditcard.csv"
    path.write_text(",".join(ULB_COLUMNS) + "\n" + ",".join(record) + "\n")
    with pytest.raises(ValueError, match=message):
        load_ulb(path, version="fixture")


@pytest.mark.parametrize("last_column", ["", "Amount", "label"])
def test_ulb_validates_header(tmp_path, last_column):
    path = tmp_path / "creditcard.csv"
    path.write_text(",".join((*ULB_COLUMNS[:-1], last_column)) + "\n")
    with pytest.raises(ValueError, match="exactly once"):
        load_ulb(path, version="fixture")


def test_ulb_does_not_freeze_a_window_with_no_frauds(ulb_csv, tmp_path):
    dataset = load_ulb(ulb_csv, version="fixture")
    dataset.labels[dataset.timestamps >= 3] = 0
    output = tmp_path / "splits.json"
    with pytest.raises(ValueError, match="test window must contain both classes"):
        freeze_ulb_splits(dataset, output)
    assert not output.exists()


def test_frozen_ulb_rejects_changed_membership(ulb_csv, tmp_path):
    output = tmp_path / "splits.json"
    freeze_ulb_splits(load_ulb(ulb_csv, version="fixture"), output)
    dataset, split, checksum = load_frozen_ulb(ulb_csv, output)
    assert dataset.version == "fixture"
    assert split.validation.tolist() == [6, 7, 8]
    assert checksum == hashlib.sha256(output.read_bytes()).hexdigest()

    manifest = json.loads(output.read_bytes())
    manifest["row_ids"]["train"][0] = manifest["row_ids"]["test"][0]
    output.write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="Frozen ULB train row IDs"):
        load_frozen_ulb(ulb_csv, output)
