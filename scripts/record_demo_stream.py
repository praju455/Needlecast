"""Record live scores for synthetic transactions so the dashboard can replay them offline."""

import argparse
import csv
import json
from pathlib import Path
from urllib.request import Request, urlopen


def call(url: str, payload: dict | None = None) -> dict:
    body = json.dumps(payload).encode() if payload is not None else None
    request = Request(url, data=body, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, help="Synthetic V1-V28 and Amount rows")
    parser.add_argument("--api", default="http://127.0.0.1:8000")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    run = call(f"{args.api}/api/runs/active")
    with args.csv.open(newline="") as source:
        rows = [{k: float(r[k]) for k in run["feature_names"]} for r in csv.DictReader(source)]
    entries = []
    for transaction in rows:
        payload = {
            "feature_schema_id": run["feature_schema_id"],
            "transaction": transaction,
            "mode": "live",
            "explain": True,
        }
        entries.append(
            {"transaction": transaction, "result": call(f"{args.api}/api/score", payload)}
        )
    recording = {"run_id": run["run_id"], "seed": run["seed"], "entries": entries}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(recording, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
