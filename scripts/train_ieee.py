"""Train the IEEE-CIS screen and QSVM second opinion, then write the serving files.

Usage: python scripts/train_ieee.py DATA_DIR SCORES_DIR
DATA_DIR holds train_transaction.csv and train_identity.csv. SCORES_DIR receives per-row
held-out scores for export_review_curves.py and must stay out of the repository.
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from needlecast_ml.features.scaling import fit_angle_scaler
from needlecast_ml.quantum.feature_maps import make_feature_map
from needlecast_ml.quantum.kernels import fidelity
from needlecast_ml.quantum.qsvm import fit_qsvm
from needlecast_ml.robustness.ieee_model import HOUR, coverage
from sklearn.decomposition import PCA
from sklearn.metrics import average_precision_score

OUT = Path(__file__).resolve().parents[1] / "ml/artifacts/ieee"
FPR_CAP = 0.01
SEEDS = (42, 43, 44)


def threshold(scores: np.ndarray, labels: np.ndarray) -> float:
    return float(np.quantile(scores[labels == 0], 1 - FPR_CAP))


def stats(scores, labels, cut) -> dict:
    flags = scores >= cut
    return {
        "average_precision": round(float(average_precision_score(labels, scores)), 4),
        "caught": int(flags[labels == 1].sum()),
        "reviews": int(flags.sum()),
        "recall": round(float(flags[labels == 1].mean()), 4),
        "precision": round(float(labels[flags].mean()), 4),
    }


def main(data: Path, scores_dir: Path) -> None:
    frame = pd.read_csv(data / "train_transaction.csv")
    frame = frame.merge(pd.read_csv(data / "train_identity.csv"), on="TransactionID", how="left")
    frame = frame.sort_values("TransactionDT", kind="stable").reset_index(drop=True)
    labels = frame.pop("isFraud").to_numpy()
    amounts = frame["TransactionAmt"].to_numpy()
    frame[HOUR] = (frame["TransactionDT"] // 3600) % 24
    frame = frame.drop(columns=["TransactionID", "TransactionDT"])
    n = len(frame)
    train_end, fit_end, val_end = int(0.6 * n), int(0.7 * n), int(0.8 * n)

    categories = {}
    for name in frame.columns:
        if not pd.api.types.is_numeric_dtype(frame[name]):
            seen = sorted(frame[name].iloc[:train_end].dropna().astype(str).unique())
            categories[name] = {value: i for i, value in enumerate(seen)}
            frame[name] = frame[name].map(categories[name])
    columns = list(frame.columns)
    x = frame.to_numpy(dtype=np.float32)
    del frame

    params = {
        "objective": "binary:logistic",
        "eval_metric": "aucpr",
        "tree_method": "hist",
        "max_depth": 9,
        "eta": 0.05,
        "subsample": 0.8,
        "colsample_bytree": 0.5,
        "min_child_weight": 3,
        "nthread": 2,
        "seed": 42,
    }
    booster = xgb.train(
        params,
        xgb.DMatrix(x[:train_end], labels[:train_end]),
        1200,
        evals=[(xgb.DMatrix(x[train_end:fit_end], labels[train_end:fit_end]), "val")],
        early_stopping_rounds=50,
        verbose_eval=100,
    )
    booster = booster[: booster.best_iteration + 1]
    margin = booster.predict(xgb.DMatrix(x), output_margin=True)
    score = 1 / (1 + np.exp(-margin))

    total = booster.get_score(importance_type="total_gain")
    gains = np.array([total.get(f"f{i}", 0.0) for i in range(len(columns))])
    order = np.argsort(-gains)
    fit, hold, test = slice(train_end, fit_end), slice(fit_end, val_end), slice(val_end, n)

    # Quantum second opinion on the uncertain band, on eight principal components.
    top = order[:60]
    median = np.nanmedian(x[:train_end, top], axis=0)
    mean = np.where(np.isnan(x[:train_end, top]), median, x[:train_end, top]).mean(axis=0)
    std = np.where(np.isnan(x[:train_end, top]), median, x[:train_end, top]).std(axis=0) + 1e-9

    def prepared(rows):
        block = x[rows][:, top]
        return (np.where(np.isnan(block), median, block) - mean) / std

    band = np.quantile(score[fit], [0.95, 0.995])
    routed = (score >= band[0]) & (score < band[1])
    feature_map = make_feature_map("angle", 8)
    scores_dir.mkdir(parents=True, exist_ok=True)
    report = {"runs": []}
    for seed in SEEDS:
        rng = np.random.default_rng(seed)
        rows = np.sort(
            np.concatenate(
                [
                    rng.choice(np.flatnonzero(labels[:train_end] == value), 600, replace=False)
                    for value in (0, 1)
                ]
            )
        )
        pca = PCA(8, random_state=seed).fit(prepared(rows))
        angles = pca.transform(prepared(rows))
        scaler = fit_angle_scaler(angles)
        states = feature_map.states(scaler.transform(angles))
        kernel = fidelity(states, states)
        kernel = (kernel + kernel.T) / 2
        model = fit_qsvm(kernel, states, rows, feature_map, "ieee-pca8", labels=labels[rows])
        quantum = np.zeros(n)
        at = np.flatnonzero(routed)
        at = at[at >= train_end]
        quantum[at] = model.score(
            scaler.transform(pca.transform(prepared(at))), schema_id="ieee-pca8"
        )
        in_fit = at[at < fit_end]
        centre, spread = quantum[in_fit].mean(), quantum[in_fit].std() + 1e-9
        shift = np.where(routed, (quantum - centre) / spread, 0.0)
        shift[:train_end] = 0
        weight = max(
            (0.0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1.0),
            key=lambda w: average_precision_score(labels[fit], margin[fit] + w * shift[fit]),
        )
        hybrid = 1 / (1 + np.exp(-(margin + weight * shift)))
        cuts = threshold(score[hold], labels[hold]), threshold(hybrid[hold], labels[hold])
        run = {
            "seed": seed,
            "quantum_weight": weight,
            "routed_share": round(float(routed[test].mean()), 4),
            "xgboost": stats(score[test], labels[test], cuts[0]),
            "hybrid": stats(hybrid[test], labels[test], cuts[1]),
        }
        report["runs"].append(run)
        print(json.dumps(run), flush=True)
        pd.DataFrame(
            {
                "label": labels[test],
                "amount": amounts[test],
                "xgboost": score[test],
                "hybrid": hybrid[test],
                "xgboost_flag": (score[test] >= cuts[0]).astype(int),
                "hybrid_flag": (hybrid[test] >= cuts[1]).astype(int),
            }
        ).to_csv(scores_dir / f"seed-{seed}.csv", index=False)

    # How much accuracy is left when only the strongest columns are present.
    cut = threshold(score[hold], labels[hold])
    kept_gain = []
    for share in (0.5, 0.7, 0.8, 0.9, 0.95):
        count = int(np.searchsorted(np.cumsum(gains[order]) / gains.sum(), share)) + 1
        partial = np.full_like(x[test], np.nan)
        partial[:, order[:count]] = x[test][:, order[:count]]
        found = booster.predict(xgb.DMatrix(partial))
        kept_gain.append({"share": share, "columns": count, **stats(found, labels[test], cut)})
        print(json.dumps(kept_gain[-1]), flush=True)

    row_floor = float(np.quantile(coverage(x[hold], gains), 0.01))
    OUT.mkdir(parents=True, exist_ok=True)
    booster.save_model(OUT / "model.json")
    meta = {
        "model_id": "ieee-xgboost-v1",
        "columns": columns,
        "categories": categories,
        "gains": [round(float(g), 3) for g in gains],
        "threshold": cut,
        "column_floor": 0.9,
        "row_floor": round(row_floor, 4),
    }
    (OUT / "meta.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")
    report.update(
        rows=n,
        test_rows=n - val_end,
        test_fraud=int(labels[test].sum()),
        trees=booster.num_boosted_rounds(),
        partial_columns=kept_gain,
        row_floor=row_floor,
        fpr_cap=FPR_CAP,
    )
    (OUT / "report.json").write_text(json.dumps(report, indent=2) + "\n")

    # A small local sample to try the upload with. Licensed Kaggle data: never commit it.
    raw = pd.read_csv(data / "train_transaction.csv")
    raw = raw.sort_values("TransactionDT", kind="stable").reset_index(drop=True)
    picks = val_end + np.concatenate(
        [np.flatnonzero(labels[test] == 1)[:8], np.flatnonzero(labels[test] == 0)[:22]]
    )
    raw.iloc[np.sort(picks)].drop(columns="isFraud").to_csv(
        scores_dir / "ieee_sample.csv", index=False
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
