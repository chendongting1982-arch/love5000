"""Reproducible DLT backtest report using the corrected fixed-size subset scores."""

from pathlib import Path
import json

import pandas as pd
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from lottery.data import load
from lottery.features import draw_features
from lottery.models import default_strategies
from lottery.backtest import run_backtest

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "method_audit"
OUT.mkdir(parents=True, exist_ok=True)

data = load("dlt")
features = draw_features(data)
start = max(data.n - 1500, data.game.front_pool * 3)
result = run_backtest(
    data=data,
    features=features,
    strategies=default_strategies(),
    start=start,
    seed=20261104,
)

result.summary[
    ["strategy", "draws", "mean_front_hits", "theoretical_hits", "diff", "se", "t_stat"]
].to_csv(OUT / "dlt_result_summary.csv", index=False)
result.logloss.drop(columns=["per_draw"], errors="ignore").to_csv(
    OUT / "dlt_probability_scores.csv", index=False
)
result.calibration.to_csv(OUT / "dlt_calibration.csv", index=False)
result.ledger.to_csv(OUT / "dlt_ticket_ledger.csv", index=False)

payload = {
    "game": result.game,
    "data_first_issue": str(data.df["issue"].iloc[0]),
    "data_last_issue": str(data.df["issue"].iloc[-1]),
    "data_last_date": str(data.df["date"].iloc[-1].date()),
    "evaluation_start_issue": str(data.df["issue"].iloc[start]),
    "evaluation_end_issue": str(data.df["issue"].iloc[result.end - 1]),
    "evaluation_draws": result.end - result.start,
    "seed": 20261104,
    "probability_model": "fixed_size_product_weight_subset",
    "interpretation": (
        "Relative weights are scored as an explicit fixed-size subset distribution; "
        "this is not the deterministic top-k picker sampling distribution."
    ),
    "summary": result.summary.to_dict(orient="records"),
    "probability_scores": result.logloss.drop(
        columns=["per_draw"], errors="ignore"
    ).to_dict(orient="records"),
}
(OUT / "dlt_method_audit_summary.json").write_text(
    json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(json.dumps(payload, ensure_ascii=False, indent=2))
