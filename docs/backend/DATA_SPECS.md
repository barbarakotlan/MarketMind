# Forecasts and historical evaluation

The backend identifies this feature set as `prediction-stack-v3`. [Prediction service](../../backend/prediction_service.py) implements the models and evaluation. [Market data handlers](../../backend/api_handlers_market_data.py) set the defaults used by the app. The [offline agent kit](../../packages/agent/README.md) uses its own simulated data and worked examples.

## What each result measures

| Result | What it tells you |
| --- | --- |
| Seven-session forecast | A path from the latest observed close through the next seven US exchange sessions. The preview uses three sessions. |
| Model agreement | How closely the component models predict the **first** close. They can agree and still be wrong. |
| Historical evaluation | Repeated predictions of the **next** close, with the actual preceding close available at each step. This measures one-session performance only. |
| Simulated returns | The result of applying a hypothetical trading rule to those historical one-session forecasts. |

## Price history

[The fetcher](../../backend/data_fetcher.py) requests two years of adjusted daily bars from yfinance. With fewer than 280 rows, it can request full daily history from Alpha Vantage when a key is configured. It prefers an adjusted history at each threshold, first 280 rows and then 120. Shorter yfinance histories remain usable by some standalone models. The providers are never spliced together.

Alpha Vantage daily closes are unadjusted. Splits can produce large changes. Adjusted history can also change as providers revise earlier prices. A backtest uses the history available at run time and cannot reconstruct every data revision an investor would have seen on each historical date.

- Rows are sorted by session. The last revision for a duplicate timestamp wins. A missing, nonpositive or nonfinite latest close makes the series unavailable. Invalid earlier closes are omitted. Large moves are retained.
- Only rows in the supplied history window can contribute to a forecast. Metadata can supply missing fields such as volume for those dates. It cannot restore later rows.
- The ensemble, preview and evaluation require at least 120 rows. Linear regression, random forest and XGBoost use up to 126 rows in standalone mode and require 40. The other standalone routes request up to 252 rows and require 200.
- Forecast dates come from the [US exchange calendar](../../backend/exchange_session_service.py). A missing date or invalid price prevents publication of a partial series.
- The in-process cache lasts five minutes. Once refreshed data arrives, the model and evaluation caches distinguish histories by dates, closes and volume, including revisions that leave the row count unchanged.

## Inputs and models

Each observed session gets a sequential integer and a closing-price target. MLForecast builds these inputs for the target session.

| Input | Values available at the forecast origin |
| --- | --- |
| Price lags | Closes 1, 2, 3, 5, 10 and 20 observations back |
| Rolling features | Mean and standard deviation over 3, 5 and 10 closes ending at lag 1, plus the three-close mean ending at lag 5 |
| Volume ratios | Preceding volume divided by its trailing 5- and 20-session means, with 1 for unavailable ratios. Future steps carry forward the last observed ratios. |
| Calendar | Target weekday, month and quarter |

MLForecast predicts subsequent steps recursively. The default ensemble combines linear regression, random forest, gradient boosting and XGBoost with StatsForecast’s AutoARIMA. Evaluation also reports the last-close and five-session seasonal naive benchmarks. These two baselines receive no ensemble weight. The separate LSTM and Transformer routes do not participate in this evaluation.

LightGBM and CatBoost are optional. Both were removed from the default environment following audit findings in LightGBM and CatBoost’s transitive Pillow dependency. Separately managed installations should verify NumPy compatibility with the offline regression suite. CatBoost 1.2.5 is incompatible with the pinned NumPy 2 stack. Check `GET /predict/models` for providers available on the running server.

## Calibration and evaluation

1. Calibrate with the most recent one-step windows before the forecast origin. The number of windows is the history length divided by 30, rounded down and constrained to 3–8. Each fit uses at most 180 rows and refits every session.
2. Normalize inverse mean absolute error across available components. Exact fits share all weight when their error is zero. If calibration fails, log the failure and use equal weights.
3. In a backtest, freeze those weights **before the first scored session**. Advance the origin one observed session at a time. Align statistical and ML results by ticker, target session and cutoff. Both sets must agree on the observed close.
4. Rank all evaluated models, including baselines, by unrounded mean absolute percentage error (MAPE). Rounded results can appear tied. MAE and RMSE use price units. R² can be negative. Directional accuracy compares both changes with the same preceding close, including the last training close on the first test day. Flat counts as a distinct direction.

| App default | Fast | Deep |
| --- | --- | --- |
| Test sessions | 60 | 60 |
| Refit interval | 10 sessions | 5 sessions |
| Training history per window | Up to 450 rows | All preceding rows |
| SHAP explanations | Off | Requested for supported linear and tree models |

The app reports the actual settings in `evaluationOptions`. SHAP uses the model from the last refit, up to 200 training feature rows as background, and the exact last scored feature row. Explanations can be unavailable even when the forecast succeeds.

### Model agreement

The API retains the field name `confidence`. Let **D** be the mean absolute distance of the next-session component prices from their arithmetic mean. The score is `95 − 100 × D / recentClose`, bounded to 55–95 and rounded to one decimal. It requires at least two forecasts. It conveys neither a probability of success nor a prediction interval.

### Trading simulation

The strategy starts with $10,000. It buys with available cash when the predicted next-session return exceeds 0.5% and sells existing shares when it falls below −0.5%. Otherwise it holds. Any remaining position is valued at the final close. Trade count records signal-driven buys and sells. Buy-and-hold uses the same initial and final closes. Outperformance is the difference in percentage points.

The simulation assumes fills at the observed close, fractional shares and zero costs, slippage and taxes. This timing can be optimistic. Sharpe uses daily portfolio changes and a 252-session annualization factor with zero risk-free rate. Maximum drawdown measures the worst decline from a running peak. Short test windows can make both unstable.

## Reproduce the checks

After installing the [backend dependencies](../../README.md), run from the repository root with Python 3.12.

```sh
backend/.venv/bin/python -m unittest discover -s backend/tests -p test_forecast_regressions.py
```

The suite uses seeded synthetic prices and volume. It fits the default forecasting stack, compares repeated cold runs, and changes later observations to check that earlier predictions stay fixed. CI also runs it inside the production image with networking disabled. These checks establish behavior on controlled inputs. They provide no evidence of future investment performance.
