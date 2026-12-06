"""Load a single verified M07 bundle for a request or operator activation."""

import hashlib
import re
from dataclasses import dataclass
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from typing import Literal
from zipfile import BadZipFile

import numpy as np
from needlecast_ml.cascade.policy import Policy
from needlecast_ml.cascade.report import CascadeBundle, CascadeReport
from needlecast_ml.features.experiment import FEATURE_NAMES
from needlecast_ml.quantum.qsvm import QuantumSVM
from sqlalchemy.exc import SQLAlchemyError
from xgboost import XGBClassifier
from xgboost.core import XGBoostError

from backend.app.services.database import RunCatalog, RunReference
from backend.app.services.errors import ServiceError

FEATURE_SCHEMA_ID = "ulb-v1"
RUN_ID = re.compile(r"[a-z0-9][a-z0-9_-]{0,63}")


def digest(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


@dataclass(frozen=True)
class PublishedBundle:
    reference: RunReference
    config: CascadeBundle
    policy: Policy
    policy_id: str
    classical: XGBClassifier
    quantum: QuantumSVM
    report: CascadeReport

    def quantum_score(self, inputs: np.ndarray) -> float:
        reduced = self.config.transform.transform(inputs, FEATURE_NAMES)
        return float(self.quantum.score(reduced, schema_id=self.config.transform.schema_id)[0])


class ModelBundles:
    def __init__(self, root: Path, catalog: RunCatalog) -> None:
        self.root = root.resolve()
        self.catalog = catalog
        self._cached = lru_cache(maxsize=4)(self._load)

    def _path(self, relative: str | Path) -> Path:
        candidate = Path(relative)
        if candidate.is_absolute() or ".." in candidate.parts:
            raise ValueError("Bundle paths must stay below the artifact root.")
        path = (self.root / candidate).resolve()
        if not path.is_relative_to(self.root) or not path.is_file():
            raise ValueError("Bundle files must be contained regular files.")
        return path

    def _read_verified(self, relative: Path | str, expected: str) -> bytes:
        payload = self._path(relative).read_bytes()
        if digest(payload) != expected:
            raise ValueError("Artifact checksum does not match its manifest.")
        return payload

    def read_evidence_asset(self, relative: str) -> bytes:
        """Read a named local report used by the published evidence projection."""
        return self._path(relative).read_bytes()

    def _load(self, reference: RunReference) -> PublishedBundle:
        try:
            report = CascadeReport.model_validate_json(
                self._read_verified(reference.report_path, reference.report_sha256)
            )
            run = next(result for result in report.runs if result.seed == reference.seed)
            root = Path(reference.report_path).parent / f"seed-{reference.seed}"
            config = CascadeBundle.model_validate_json(
                self._read_verified(root / "policy.json", run.bundle_sha256)
            )
            option = next(
                option.validation
                for option in run.options
                if option.validation.routing_budget
                == (run.selected_budget if reference.policy == "selected" else 0.0)
            )
            if (
                config.seed != reference.seed
                or config.dataset_sha256 != report.dataset_sha256
                or config.split_manifest_sha256 != report.split_manifest_sha256
                or config.features_sha256 != report.features_sha256
                or config.deadline_seconds != report.deadline_seconds
                or not 0 < config.deadline_seconds <= 0.05
                or tuple(config.transform.input_features) != FEATURE_NAMES
                or option not in config.validation_candidates
            ):
                raise ValueError("Run metadata and policy are incompatible.")
            classical = XGBClassifier(n_jobs=1)
            classical.load_model(
                bytearray(self._read_verified(root / "xgboost.json", config.xgboost_sha256))
            )
            quantum = QuantumSVM.load(
                BytesIO(self._read_verified(root / "qsvm.npz", config.qsvm_sha256))
            )
            if (
                classical.n_features_in_ != len(FEATURE_NAMES)
                or quantum.schema_id != config.transform.schema_id
                or quantum.feature_map.width != config.transform.width
            ):
                raise ValueError("Model inputs do not match the published transform.")
            result = PublishedBundle(
                reference,
                config,
                option.policy,
                digest(f"{run.bundle_sha256}:{reference.policy}".encode()),
                classical,
                quantum,
                report,
            )
            sample = np.zeros((1, len(FEATURE_NAMES)))
            raw = classical.predict_proba(sample)[:, 1]
            q_score = result.quantum_score(sample)
            scores = np.r_[
                config.calibration.scores(raw[:, None]), config.combiner.scores([[raw[0], q_score]])
            ]
            if not np.all((scores >= 0) & (scores <= 1)):
                raise ValueError("The models did not produce valid smoke-test scores.")
            return result
        except (
            ValueError,
            OSError,
            StopIteration,
            KeyError,
            EOFError,
            BadZipFile,
            XGBoostError,
        ) as error:
            raise ServiceError(
                503, "bundle_invalid", "The model bundle failed validation."
            ) from error

    def get(self, run_id: str | None = None) -> PublishedBundle:
        if run_id is not None and not RUN_ID.fullmatch(run_id):
            raise ServiceError(404, "run_missing", "The requested run is unavailable.")
        try:
            reference = self.catalog.find(run_id)
        except SQLAlchemyError as error:
            raise ServiceError(
                503, "catalog_unavailable", "The run catalog is unavailable."
            ) from error
        if reference is None:
            if run_id is None:
                raise ServiceError(503, "bundle_missing", "No live model bundle is active.")
            raise ServiceError(404, "run_missing", "The requested run is unavailable.")
        return self._cached(reference)

    def publish(
        self, run_id: str, report_path: str, seed: int, policy: Literal["classical", "selected"]
    ) -> PublishedBundle:
        if not RUN_ID.fullmatch(run_id) or run_id == "active":
            raise ServiceError(
                422, "run_id_invalid", "Use a lowercase run ID of up to 64 characters."
            )
        try:
            report_sha = digest(self._path(report_path).read_bytes())
        except (ValueError, OSError) as error:
            raise ServiceError(
                503, "bundle_invalid", "The model bundle failed validation."
            ) from error
        reference = RunReference(run_id, report_path, report_sha, seed, policy)
        bundle = self._load(reference)
        self.catalog.activate(reference)
        return bundle

    def rollback(self, run_id: str) -> PublishedBundle:
        bundle = self.get(run_id)
        fresh = self._load(bundle.reference)
        self.catalog.activate(fresh.reference, action="rollback")
        return fresh
