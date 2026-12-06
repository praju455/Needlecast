"""Validate and activate an offline experiment from an operator-controlled shell."""

import argparse
from typing import Literal

from sqlalchemy import create_engine
from sqlalchemy.exc import SQLAlchemyError

from backend.app.config import ApiSettings
from backend.app.services.database import RunCatalog
from backend.app.services.errors import ServiceError
from backend.app.services.model_bundles import ModelBundles


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    operations = parser.add_subparsers(dest="operation", required=True)
    publish = operations.add_parser("activate")
    publish.add_argument("run_id")
    publish.add_argument("--report", required=True, help="M07 report path relative to BUNDLE_DIR")
    publish.add_argument("--seed", required=True, type=int)
    publish.add_argument("--enable-quantum", action="store_true")
    operations.add_parser("rollback").add_argument("run_id")
    args = parser.parse_args()
    settings = ApiSettings()
    if settings.database_url is None:
        parser.exit(1, "Set DATABASE_URL and migrate the catalog before activation.\n")
    engine = create_engine(settings.database_url.get_secret_value())
    try:
        bundles = ModelBundles(settings.bundle_dir, RunCatalog(engine))
        if args.operation == "activate":
            policy: Literal["selected", "classical"] = (
                "selected" if args.enable_quantum else "classical"
            )
            result = bundles.publish(args.run_id, args.report, args.seed, policy)
        else:
            result = bundles.rollback(args.run_id)
    except ServiceError as error:
        parser.exit(1, f"{error.code}: {error.message}\n")
    except SQLAlchemyError:
        parser.exit(1, "The run catalog could not be updated.\n")
    finally:
        engine.dispose()
    print(f"Active run {result.reference.id} with {result.reference.policy} policy.")


if __name__ == "__main__":
    main()
