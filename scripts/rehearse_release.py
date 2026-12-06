"""Exercise a staged package without changing a running Needlecast catalog."""

import argparse
import json
import os
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, select

from backend.app.config import ROOT, ApiSettings
from backend.app.main import create_app
from backend.app.services.database import RunCatalog, activation_events
from backend.app.services.errors import ServiceError
from backend.app.services.model_bundles import ModelBundles
from scripts.package_release import CASCADE, MANIFEST, sha256, verify


def rehearse(package: Path) -> dict[str, object]:
    verify(package)
    package_manifest = sha256((package / MANIFEST).read_bytes())
    with TemporaryDirectory(prefix="needlecast-rehearsal-") as temporary:
        root = Path(temporary)
        fixtures = root / "bundles"
        shutil.copytree(package, fixtures)
        corrupt = fixtures / "corrupt"
        shutil.copytree(fixtures / Path(CASCADE).parent, corrupt)
        (corrupt / "seed-42" / "qsvm.npz").write_bytes(b"intentionally corrupted")
        url = f"sqlite:///{root / 'catalog.db'}"
        with patch.dict(os.environ, {"DATABASE_URL": url}):
            command.upgrade(Config(str(ROOT / "backend/alembic.ini")), "head")
        engine = create_engine(url)
        try:
            bundles = ModelBundles(fixtures, RunCatalog(engine))
            prior = bundles.publish("prior-release", CASCADE, 42, "classical")
            settings = ApiSettings(database_url=SecretStr(url), bundle_dir=fixtures)
            with TestClient(create_app(settings)) as client:
                metadata = client.get("/api/runs/active")
                metadata.raise_for_status()
                body = metadata.json()
                request = {
                    "mode": "live",
                    "feature_schema_id": body["feature_schema_id"],
                    "transaction": dict.fromkeys(body["feature_names"], 0.0),
                }

                def score() -> dict:
                    result = client.post("/api/score", json=request)
                    result.raise_for_status()
                    return result.json()

                client.get("/health").raise_for_status()
                before = score()
                candidate = bundles.publish("candidate-release", CASCADE, 43, "classical")
                on_candidate = score()
                try:
                    bundles.publish("corrupt-release", "corrupt/report.json", 42, "classical")
                except ServiceError as error:
                    if error.code != "bundle_invalid":
                        raise
                    rejected = error.code
                else:
                    raise ValueError("The invalid model bundle was accepted.")
                if score()["bundle_id"] != candidate.reference.id:
                    raise ValueError("The rejected publication changed the active run.")
                bundles.rollback(prior.reference.id)
                after = score()
                health = client.get("/health")
                health.raise_for_status()
                compared = ("bundle_id", "policy_id", "final_score", "threshold", "decision")
                if (
                    before["bundle_id"] != prior.reference.id
                    or on_candidate["bundle_id"] != candidate.reference.id
                    or any(before[key] != after[key] for key in compared)
                ):
                    raise ValueError("Rollback did not restore the original scoring output.")
            with engine.connect() as conn:
                rows = conn.execute(
                    select(
                        activation_events.c.action,
                        activation_events.c.previous_run_id,
                        activation_events.c.run_id,
                    ).order_by(activation_events.c.id)
                ).mappings()
                events = [dict(row) for row in rows]
            delta = [(row["action"], row["previous_run_id"], row["run_id"]) for row in events]
            if delta != [
                ("activate", None, "prior-release"),
                ("activate", "prior-release", "candidate-release"),
                ("rollback", "candidate-release", "prior-release"),
            ]:
                raise ValueError("Unexpected committed activation audit.")
        finally:
            engine.dispose()
    return {
        "schema_version": 1,
        "experiment": "needlecast-release-rehearsal",
        "package_manifest_sha256": package_manifest,
        "catalog": "isolated SQLite",
        "transport": "FastAPI TestClient",
        "bundle_transitions": [before["bundle_id"], on_candidate["bundle_id"], after["bundle_id"]],
        "corrupt_publication": rejected,
        "score_and_policy_restored": True,
        "health_after_rollback": health.json(),
        "activation_audit": events,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.output.exists():
            raise ValueError("The rehearsal report already exists. Choose a new destination.")
        result = rehearse(args.package)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, indent=2, sort_keys=True)
            stream.write("\n")
    except (ValueError, OSError, ServiceError) as error:
        parser.exit(1, f"Release rehearsal failed: {error}\n")
    print(f"Verified local rollback and recorded {args.output}")


if __name__ == "__main__":
    main()
