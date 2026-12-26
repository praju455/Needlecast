"""Save verdicts for the recorded stream so the dashboard can explain it offline."""

import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen


def call(url: str, payload: dict) -> dict:
    request = Request(
        url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"}
    )
    with urlopen(request, timeout=120) as response:
        return json.load(response)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path, help="Output of record_demo_stream.py")
    parser.add_argument("--api", default="http://127.0.0.1:8000")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    entries = json.loads(args.recording.read_text())["entries"]
    items = [
        {
            "ref": f"Transaction {number}",
            "amount": entry["transaction"]["Amount"],
            "result": entry["result"],
        }
        for number, entry in enumerate(entries, 1)
    ]
    verdicts = []
    for start in range(0, len(items), 10):
        group = {"items": items[start : start + 10]}
        verdicts += call(f"{args.api}/api/assistant/verdicts", group)["verdicts"]
    summary = call(f"{args.api}/api/assistant/summary", {"items": items})
    ids = [item["result"]["request_id"] for item in items]
    saved = {"verdicts": dict(zip(ids, verdicts, strict=True)), "summary": summary}
    args.output.write_text(json.dumps(saved, separators=(",", ":"), ensure_ascii=False) + "\n")
    written = sum(verdict["source"] == "ai" for verdict in verdicts)
    print(f"Saved {len(verdicts)} verdicts, {written} written by AI. Summary: {summary['source']}.")


if __name__ == "__main__":
    main()
