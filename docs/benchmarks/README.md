# Can the ensemble beat the last close?

**The previous close was more accurate on all five stocks in this test.** Across 300 one-session forecasts, it missed the actual close by 1.25% on average. MarketMind’s ensemble missed by 1.49%. Reusing the price from five sessions earlier produced 2.74% error.

The score is mean absolute percentage error (MAPE). For each forecast, divide the absolute dollar miss by that session’s actual close and multiply by 100. Average the results before rounding. Lower is better.

| Stock | Previous close | Five sessions earlier | MarketMind ensemble |
| --- | ---: | ---: | ---: |
| AAPL | **1.85%** | 4.15% | 2.20% |
| FB | **2.03%** | 4.25% | 2.16% |
| GOOG | **0.84%** | 2.32% | 1.46% |
| IBM | **0.67%** | 1.38% | 0.71% |
| MSFT | **0.84%** | 1.61% | 0.94% |
| All 300 observations | **1.25%** | 2.74% | 1.49% |

## Check one prediction by hand

For AAPL on December 4, 2012, the previous close was $586.19 and the actual close was $575.8454. The previous-close forecast missed by $10.3446, or about 1.80%. The ensemble predicted about $585.45 and missed by about 1.67%. The ensemble won that day, even though it lost over the full period.

[Inspect all 300 rows](predictions.csv) or [compare all eight models](scores.csv). The second file includes MAE, RMSE, MAPE, R² and directional accuracy. A forecast that simply repeats the last close always predicts a flat move. Its directional score counts only flat outcomes. A low price error alone tells you little about whether a model can call the direction of a move.

## Design and limits

- **Universe and dates.** All five symbols in the pinned dataset, each scored on the last 60 sessions, December 4, 2012 through March 1, 2013. The loader takes the last 504 observations per stock. FB had only 196. Every symbol receives equal weight.
- **Data.** The [compressed input](stocks.csv.gz) is an unchanged copy of [Bokeh’s stock data](https://github.com/bokeh/bokeh_sampledata/blob/d15511fb06b9bad0278af177bbcb82648764334c/src/bokeh_sampledata/_data/stocks.csv.gz). Bokeh [documents its public-domain Quandl WIKI source and fields](https://github.com/bokeh/bokeh_sampledata/blob/d15511fb06b9bad0278af177bbcb82648764334c/src/bokeh_sampledata/stocks.py). We use the original unadjusted Close and Volume columns. Adjusted closes would incorporate later corporate actions. The app normally requests adjusted prices from yfinance, so this exercise uses a different price basis.
- **Timing.** Each prediction targets one session ahead. Only earlier observed closes and volume inform that forecast. The [production evaluator](../../backend/prediction_service.py) uses fast mode, at most 450 training rows and a refit every ten sessions. Weights are calibrated before the first test date. See [inputs, models and timing](../backend/DATA_SPECS.md).
- **Scope.** Five selected US technology stocks over one historical period cannot establish general performance. This comparison measures neither the seven-session path nor trading returns. It does not use the six fictional series from the browser lesson. Historical data may include provider corrections.

## Reproduce it

From the repository root, use Python 3.12. The first command uses only the standard library. It checks the source checksum, dates, actual closes and both lagged baselines, then recomputes every published metric from the individual predictions.

```sh
python3.12 docs/benchmarks/verify.py
```

To fit the models again, use a fresh default backend environment. On macOS install `libomp` for XGBoost first. No provider key, database, running server or network is needed after dependency installation.

```sh
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
backend/.venv/bin/python docs/benchmarks/run.py --output build/benchmark
python3.12 docs/benchmarks/verify.py build/benchmark
diff -u docs/benchmarks/scores.csv build/benchmark/scores.csv
```

[The runner](run.py) supplies the fixed data at the fetch boundary and records the unrounded arrays passed to the app’s metric function. It checks their alignment against the returned forecasts. The [independent verifier](verify.py) uses no model code. Published outputs were generated twice on macOS ARM64 with the default installation, with identical files. Different numerical libraries or hardware can affect fitted values. The optimizer may emit numerical warnings while evaluating candidate models. The runner rejects incomplete or nonfinite predictions.
