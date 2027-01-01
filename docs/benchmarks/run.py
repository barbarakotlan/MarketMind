"""Reproduce the historical v1.0.0 comparison using the default backend environment."""
from __future__ import annotations

import argparse
import csv
import hashlib
import math
import sys
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "backend"))
import prediction_service as service

DIGEST = "5abadf99b2d394f920120a27de6f0df129859d71d4cfb0bf661bcc99446ab1fd"
UNIVERSE = ["AAPL", "FB", "GOOG", "IBM", "MSFT"]
MODELS = ["naive", "seasonal_naive_5", "auto_arima", "linear_regression",
          "random_forest", "gradient_boosting", "xgboost", "ensemble"]
DAYS = 60


def evaluate(symbol, bars):
    # Only replace the network source. Observe the arrays sent to the real
    # scorer so that the CSV preserves precision beyond the UI's two decimals.
    service._CACHE.clear()
    with patch.object(service, "prepare_data_for_ml", return_value=bars), \
            patch.object(service, "_evaluation_metrics", wraps=service._evaluation_metrics) as scorer:
        result = service.rolling_window_backtest(
            symbol, test_days=DAYS, fast_mode=True, max_train_rows=450,
            retrain_frequency=10, include_explanations=False,
        )
    if not result or set(result["models"]) != set(MODELS):
        raise RuntimeError(f"{symbol} requires the default installation and all five component models")
    expected = bars.index[-DAYS:].strftime("%Y-%m-%d").tolist()
    if result["dates"] != expected:
        raise ValueError(f"{symbol} sessions disagree with the source")
    actual = bars.Close.tail(DAYS).to_numpy()
    series = {}
    for name, call in zip(result["models"], scorer.call_args_list, strict=True):
        observed, predictions = call.args
        np.testing.assert_allclose(observed, actual, rtol=1e-7, atol=0)
        if [round(float(value), 2) for value in predictions] != result["models"][name]["predictions"]:
            raise ValueError(f"Predictions disagree with the app for {symbol} {name}")
        series[name] = predictions
    for name, lag in (("naive", 1), ("seasonal_naive_5", 5)):
        reference = bars.Close.shift(lag).tail(DAYS).to_numpy()
        np.testing.assert_allclose(series[name], reference, rtol=1e-7, atol=0)
    if any(len(values) != DAYS or not all(map(math.isfinite, values)) for values in series.values()):
        raise ValueError(f"Incomplete predictions for {symbol}")
    rows = [
        dict(symbol=symbol, session=date, actual=actual[i],
             **{model: series[model][i] for model in MODELS})
        for i, date in enumerate(expected)
    ]
    metrics = [dict(symbol=symbol, model=model, **result["models"][model]["metrics"]) for model in MODELS]
    return rows, metrics


def run(output):
    source = HERE / "stocks.csv.gz"
    if hashlib.sha256(source.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Unexpected stock data checksum")
    data = pd.read_csv(source, parse_dates=["Date"])
    if sorted(data.Ticker.unique()) != UNIVERSE:
        raise ValueError("Unexpected stock universe")
    predictions, scores = [], []
    dates = None
    for symbol in UNIVERSE:
        frame = data[data.Ticker == symbol].set_index("Date").sort_index().tail(504)
        if not frame.index.is_unique or frame[["Close", "Volume"]].isna().any().any():
            raise ValueError(f"Invalid input for {symbol}")
        window = frame.index[-DAYS:]
        if dates is not None and not window.equals(dates):
            raise ValueError(f"Misaligned test window for {symbol}")
        dates = window
        print(symbol, len(frame), dates[0].date(), dates[-1].date(), flush=True)
        rows, metrics = evaluate(symbol, frame[["Open", "High", "Low", "Close", "Volume"]])
        predictions.extend(rows)
        scores.extend(metrics)
    output.mkdir(exist_ok=True, parents=True)
    for name, records in (("predictions", predictions), ("scores", scores)):
        with (output / f"{name}.csv").open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(records[0]), lineterminator="\n")
            writer.writeheader()
            writer.writerows(records)
    print(pd.DataFrame(scores).pivot(index="symbol", columns="model", values="mape").to_string())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="Folder for scores.csv and predictions.csv")
    run(parser.parse_args().output)
