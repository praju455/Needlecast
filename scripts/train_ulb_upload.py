"""Train the XGBoost model that scores uploaded ULB files, then write the serving files.

Usage: python scripts/train_ulb_upload.py DATA_CSV
The split is chronological: 60% to train, 10% to stop early, 10% to set the threshold, 20% to test.
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import average_precision_score, f1_score

OUT = Path(__file__).resolve().parents[1] / "ml/artifacts/ulb"
FPR_CAP = 0.001
COLUMNS = [*(f"V{i}" for i in range(1, 29)), "Amount"]


def main(path: Path) -> None:
    frame = pd.read_csv(path).sort_values("Time", kind="stable")
    x = frame[COLUMNS].to_numpy(dtype=np.float32)
    y = frame["Class"].to_numpy()
    a, b, c = (int(share * len(frame)) for share in (0.6, 0.7, 0.8))
    params = {
        "objective": "binary:logistic",
        "eval_metric": "aucpr",
        "tree_method": "hist",
        "max_depth": 4,
        "eta": 0.05,
        "subsample": 0.8,
        "colsample_bytree": 0.8,
        "nthread": 2,
        "seed": 42,
    }
    booster = xgb.train(
        params,
        xgb.DMatrix(x[:a], y[:a]),
        800,
        evals=[(xgb.DMatrix(x[a:b], y[a:b]), "val")],
        early_stopping_rounds=60,
        verbose_eval=False,
    )
    booster = booster[: booster.best_iteration + 1]
    scores = booster.predict(xgb.DMatrix(x))
    cut = float(np.quantile(scores[b:c][y[b:c] == 0], 1 - FPR_CAP))
    test, labels = scores[c:], y[c:]
    flags = test >= cut
    report = {
        "test_rows": len(labels),
        "test_fraud": int(labels.sum()),
        "average_precision": round(float(average_precision_score(labels, test)), 4),
        "f1": round(float(f1_score(labels, flags)), 4),
        "caught": int(flags[labels == 1].sum()),
        "reviews": int(flags.sum()),
    }
    total = booster.get_score(importance_type="total_gain")
    OUT.mkdir(parents=True, exist_ok=True)
    booster.save_model(OUT / "model.json")
    meta = {
        "model_id": "ulb-upload-xgboost-v1",
        "columns": COLUMNS,
        "categories": {},
        "gains": [round(float(total.get(f"f{i}", 0.0)), 3) for i in range(len(COLUMNS))],
        "threshold": cut,
        "amount_column": "Amount",
        "genuine_flag_rate": FPR_CAP,
        # ULB has no blank values, so a row with any gap is not scored.
        "column_floor": 0.999,
        "row_floor": 0.999,
    }
    (OUT / "meta.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")
    (OUT / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(report, cut)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
