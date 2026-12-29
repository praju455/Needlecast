"""Score IEEE-CIS rows with their own XGBoost model, and refuse rows with too little information."""

import json
from pathlib import Path
from threading import Lock
from typing import Any

import numpy as np
from needlecast_ml.robustness.ieee_model import HOUR, coverage, encode

from backend.app.schemas.ieee import IeeeDriver, IeeeResponse, IeeeResult
from backend.app.services.errors import ServiceError

MODEL_DIR = Path(__file__).resolve().parents[3] / "ml/artifacts/ieee"
ULB_MODEL_DIR = MODEL_DIR.with_name("ulb")


class IeeeModel:
    def __init__(self, directory: Path = MODEL_DIR) -> None:
        self.directory = directory
        self._loaded: tuple[Any, dict, np.ndarray] | None = None
        self._lock = Lock()

    def _load(self) -> tuple[Any, dict, np.ndarray]:
        with self._lock:
            if self._loaded is None:
                try:
                    import xgboost as xgb

                    meta = json.loads((self.directory / "meta.json").read_text())
                    booster = xgb.Booster(model_file=str(self.directory / "model.json"))
                except (ImportError, OSError, ValueError) as error:
                    raise ServiceError(
                        503, "ieee_unavailable", "The model for this dataset is not installed."
                    ) from error
                self._loaded = booster, meta, np.array(meta["gains"])
            return self._loaded

    def score(self, rows: list[dict[str, Any]]) -> IeeeResponse:
        booster, meta, gains = self._load()
        import xgboost as xgb

        columns: list[str] = meta["columns"]
        supplied = {name for row in rows for name in row}
        if "TransactionDT" in supplied:
            supplied.add(HOUR)
        present = np.array([name in supplied for name in columns])
        column_coverage = float(gains[present].sum() / gains.sum())
        matrix = encode(rows, columns, meta["categories"])
        row_coverage = coverage(matrix, gains)
        data = xgb.DMatrix(matrix)
        scores = booster.predict(data)
        contributions = booster.predict(data, pred_contribs=True)[:, :-1]
        amount = columns.index(meta.get("amount_column", "TransactionAmt"))
        ranked = np.argsort(-gains)
        filled = ~np.isnan(matrix)
        total = filled.sum(axis=0)
        results = []
        for i in range(len(rows)):
            # A gap is a value most other rows have. Columns that are usually empty are not asked for.
            usual = (total - filled[i]) * 2 > len(rows) - 1 if len(rows) > 1 else ~filled[i]
            empty = [j for j in ranked if not filled[i, j] and usual[j] and gains[j] > 0]
            empty.sort(key=lambda j: j != amount)  # Scoring needs the amount, so ask for it first.
            blank = list(
                dict.fromkeys(
                    "TransactionDT" if columns[j] == HOUR else columns[j] for j in empty[:6]
                )
            )
            enough = (
                column_coverage >= meta["column_floor"]
                and row_coverage[i] >= meta["row_floor"]
                and not np.isnan(matrix[i, amount])
            )
            if not enough:
                results.append(
                    IeeeResult(
                        row=i + 1,
                        status="not_enough",
                        coverage=float(row_coverage[i]),
                        blank=blank,
                    )
                )
                continue
            strongest = np.argsort(-contributions[i])[:3]
            results.append(
                IeeeResult(
                    row=i + 1,
                    status="scored",
                    blank=blank,
                    coverage=float(row_coverage[i]),
                    score=float(scores[i]),
                    decision="review" if scores[i] >= meta["threshold"] else "clear",
                    drivers=[
                        IeeeDriver(column=columns[j], contribution=float(contributions[i, j]))
                        for j in strongest
                        if contributions[i, j] > 0
                    ],
                )
            )
        missing = [columns[j] for j in np.argsort(-gains) if not present[j]][:10]
        return IeeeResponse(
            model_id=meta["model_id"],
            threshold=meta["threshold"],
            genuine_flag_rate=meta.get("genuine_flag_rate", 0.01),
            column_coverage=column_coverage,
            required_coverage=meta["column_floor"],
            missing_columns=missing,
            results=results,
        )
