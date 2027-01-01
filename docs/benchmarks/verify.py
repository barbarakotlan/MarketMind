"""Audit the published tables independently. Requires only Python 3.12."""
import csv
import gzip
import hashlib
import math
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS = "naive seasonal_naive_5 auto_arima linear_regression random_forest gradient_boosting xgboost ensemble".split()
TICKERS = ["AAPL", "FB", "GOOG", "IBM", "MSFT"]


def check(condition, message):
    if not condition:
        raise ValueError(message)


def sign(value):
    return (value > 0) - (value < 0)


def metrics(rows, model):
    prices = [float(r["actual"]) for r in rows]
    forecast = [float(r[model]) for r in rows]
    previous = [float(r["naive"]) for r in rows]
    errors = [abs(y - p) for y, p in zip(prices, forecast, strict=True)]
    matches = [sign(y - last) == sign(p - last) for y, p, last in zip(prices, forecast, previous, strict=True)]
    return {
        "mae": statistics.mean(errors),
        "rmse": math.sqrt(statistics.mean(e**2 for e in errors)),
        "mape": 100 * statistics.mean(e / y for e, y in zip(errors, prices, strict=True)),
        "r_squared": 1 - statistics.mean(e**2 for e in errors) / statistics.pvariance(prices),
        "directional_accuracy": 100 * statistics.mean(matches),
    }


def verify(directory):
    source = HERE / "stocks.csv.gz"
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    check(digest == "5abadf99b2d394f920120a27de6f0df129859d71d4cfb0bf661bcc99446ab1fd", "Source changed")
    with gzip.open(source, "rt") as stream:
        bars = list(csv.DictReader(stream))
    with (directory / "predictions.csv").open() as stream:
        forecasts = list(csv.DictReader(stream))
    with (directory / "scores.csv").open() as stream:
        scores = list(csv.DictReader(stream))
    check(len(forecasts) == 300 and len(scores) == 40, "Wrong number of rows")
    lookup = {(r["symbol"], r["model"]): r for r in scores}
    for ticker in TICKERS:
        history = [bar for bar in bars if bar["Ticker"] == ticker]
        rows = [r for r in forecasts if r["symbol"] == ticker]
        check(len(rows) == 60, f"Incomplete test for {ticker}")
        for i, row in enumerate(rows, start=len(history) - len(rows)):
            check(row["session"] == history[i]["Date"], f"Wrong date for {ticker}")
            for name, lag in (("actual", 0), ("naive", 1), ("seasonal_naive_5", 5)):
                check(float(row[name]) == float(history[i - lag]["Close"]), f"Wrong {name} for {ticker}")
        for model in MODELS:
            for name, value in metrics(rows, model).items():
                digits = 4 if name == "r_squared" else 2
                check(round(value, digits) == float(lookup[ticker, model][name]), f"{ticker} {model} {name} mismatch")
    for model in MODELS:
        print(f'{model:22} {metrics(forecasts, model)["mape"]:.2f}%')


if __name__ == "__main__":
    verify(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE)
