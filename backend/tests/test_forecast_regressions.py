"""Real local model fits, with synthetic data and no market/network dependencies."""
import os
import sys
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
import api
import prediction_service as p


def bars(n=150):
    rng = np.random.RandomState(420)
    return p._standardize_ohlcv(pd.DataFrame({
        "Close": 100 + np.cumsum(rng.normal(0, 1.3, n)),
        "Volume": rng.uniform(50000, 200000, n),
    }, index=pd.bdate_range("2025-01-02", periods=n)))


class ForecastRegressionTests(unittest.TestCase):
    def setUp(self):
        p._CACHE.clear()
        self.addCleanup(p._CACHE.clear)
        limiter = patch.object(api.limiter, "enabled", False)
        limiter.start()
        self.addCleanup(limiter.stop)

    def test_history_fallback_requests_each_provider_at_most_once(self):
        import data_fetcher
        for primary, fallback, expected in ((300, 420, 300), (150, 400, 400), (150, 200, 150),
                                            (50, 130, 130), (45, 60, 45)):
            with patch.object(data_fetcher, "fetch_from_yfinance", return_value=bars(primary)) as yf, \
                    patch.object(data_fetcher, "fetch_from_alpha_vantage", return_value=bars(fallback)) as av:
                result = p._load_canonical_ohlcv(f"TEST{primary}_{fallback}")
            self.assertEqual(len(result), expected)
            yf.assert_called_once()
            self.assertEqual(av.call_count, int(primary < 280))

    def test_missing_provider_key_skips_network_and_incomplete_calendar_stops_before_fit(self):
        import data_fetcher
        with patch.object(data_fetcher, "ALPHA_VANTAGE_API_KEY", None), patch.object(data_fetcher.requests, "get") as get:
            self.assertIsNone(data_fetcher.fetch_from_alpha_vantage("TEST"))
            get.assert_not_called()
        with patch.object(p.exchange_session_service, "get_next_session_dates", return_value=[]), \
                patch.object(p, "_build_mlforecast") as build:
            with self.assertRaises(p.exchange_session_service.ExchangeSessionError):
                p.linear_regression_predict(bars())
            build.assert_not_called()

    def test_sliced_dataset_cannot_restore_future_bars_from_metadata(self):
        history = bars(310)
        with patch.object(p, "_load_canonical_ohlcv", return_value=history):
            frame = p.create_dataset("TEST", period="6mo")
        visible = frame.iloc[:-10].copy()
        visible.iloc[-1, 0] += 5
        actual = p._coerce_ohlcv_from_input(visible)
        pd.testing.assert_index_equal(actual.index, visible.index)
        pd.testing.assert_series_equal(actual.Close, visible.Close)
        pd.testing.assert_series_equal(actual.Volume, history.loc[visible.index].Volume)
        self.assertTrue(p._coerce_ohlcv_from_input(frame.iloc[:0]).empty)
        self.assertEqual(p.get_future_prediction_dates(visible, 1)[0],
                         p._future_session_dates(visible.index[-1], 1)[0])

    def test_revisions_invalidate_evaluation_and_snapshot_even_at_same_length(self):
        history = bars()
        with patch.object(p, "_load_canonical_ohlcv", return_value=history), \
                patch.object(p, "_build_ml_models", side_effect=lambda: {"linear_regression": p.LinearRegression()}):
            before = p.rolling_window_backtest("TEST", test_days=6)
            quote = p.get_prediction_snapshot("TEST")
            history.iloc[-1, 3] += 20
            after = p.rolling_window_backtest("TEST", test_days=6)
            revised = p.get_prediction_snapshot("TEST")
        self.assertNotEqual(quote["recentClose"], revised["recentClose"])
        self.assertEqual(after["actuals"][-1], revised["recentClose"])
        self.assertNotEqual(before["actuals"], after["actuals"])
        for name in before["models"]:
            self.assertEqual(before["models"][name]["predictions"], after["models"][name]["predictions"])

    def test_cold_runs_agree_and_later_data_cannot_affect_earlier_scores(self):
        history = bars()
        with patch.object(p, "_load_canonical_ohlcv", return_value=history):
            first = p.rolling_window_backtest("TEST", test_days=6, retrain_frequency=3)
            p._CACHE.clear()
            self.assertEqual(first, p.rolling_window_backtest("TEST", test_days=6, retrain_frequency=3))
            history.iloc[-3:, 3] += 15
            history.iloc[-3:, 4] *= 7
            p._CACHE.clear()
            revised = p.rolling_window_backtest("TEST", test_days=6, retrain_frequency=3)
        self.assertNotEqual(first["actuals"][-3:], revised["actuals"][-3:])
        for name, model in first["models"].items():
            self.assertEqual(model["predictions"][:4], revised["models"][name]["predictions"][:4], name)

    def test_zero_validation_errors_share_weight_instead_of_being_dropped(self):
        with patch.object(p, "_build_mlforecast") as ml, patch.object(p, "_build_statsforecast") as stats:
            ml.return_value.cross_validation.return_value = pd.DataFrame({
                "y": [100, 101], "linear_regression": [100, 101], "random_forest": [100, 102],
            })
            stats.return_value.cross_validation.return_value = pd.DataFrame({
                "y": [100, 101], "auto_arima": [100, 101],
            })
            weights = p._ensemble_weights_from_recent_cv(bars(), "TEST")
        self.assertEqual(weights.get("random_forest", 0), 0)
        self.assertEqual(weights["linear_regression"], 0.5)
        self.assertEqual(weights["auto_arima"], 0.5)

    def test_ranking_uses_unrounded_error(self):
        frame = pd.DataFrame({
            "ds": range(146, 151), "cutoff": range(145, 150), "y": 100.,
            "naive": 101.004, "linear_regression": 101.001, "auto_arima": 105.,
        })
        with patch.object(p, "_load_canonical_ohlcv", return_value=bars()), \
                patch.object(p, "_prepare_cv_frames", return_value=frame), \
                patch.object(p, "_ensemble_weights_from_recent_cv", return_value={"auto_arima": 1.}):
            result = p.rolling_window_backtest("TEST", test_days=5)
        self.assertEqual(result["models"]["naive"]["metrics"]["mape"],
                         result["models"]["linear_regression"]["metrics"]["mape"])
        self.assertEqual(result["best_model"], "linear_regression")

    def test_fallback_describes_agreement_without_a_probability(self):
        from marketmind_ai import _fallback_market_bullets
        bullets = _fallback_market_bullets(
            asset_type="stock", asset_name="TEST", fundamentals={}, quote={},
            prediction={"recentClose": 100, "recentPredicted": 102, "confidence": 85},
        )
        self.assertIn("model agreement", bullets[-1])
        self.assertIn("85/100", bullets[-1])
        self.assertNotIn("85%", bullets[-1])

    def test_cv_predictions_match_sessions_even_if_provider_order_changes(self):
        base = pd.DataFrame({"unique_id": ["TEST"] * 2, "ds": [5, 6], "cutoff": [4, 5], "y": [80., 90.]})
        stats = base.assign(naive=[75., 80.])
        ml = base.assign(linear_regression=[82., 93.]).iloc[::-1].reset_index(drop=True)
        self.assertEqual(p._merge_cv_frames(stats, ml).linear_regression.tolist(), [82., 93.])
        for bad in [ml.iloc[:1], ml.assign(cutoff=2), ml.assign(y=99), pd.concat([ml, ml])]:
            with self.assertRaises(ValueError):
                p._merge_cv_frames(stats, bad)

    def test_duplicate_session_is_scored_only_once_using_latest_revision(self):
        data = bars()
        replacement = data.iloc[-1:].assign(Close=456.0)
        fixed = p._standardize_ohlcv(pd.concat([data, replacement]))
        self.assertEqual(len(fixed), len(data))
        self.assertEqual(fixed.Close.iloc[-1], 456.0)

    def test_mm01_pinned_stack_runs_offline_forecast(self):
        # Exercise the lazy MLForecast/CatBoost import which a mocked route misses.
        with patch.object(p, "_load_canonical_ohlcv", return_value=bars()), \
                patch.object(api.yf, "Ticker") as ticker, \
                patch.object(api, "verify_clerk_token", return_value={"sub": "forecast-test"}):
            ticker.return_value.info = {"symbol": "TEST"}
            client = api.app.test_client()
            for route in ("/predict/LinReg/TEST", "/predict/ensemble/TEST", "/evaluate/TEST?test_days=10"):
                with self.subTest(route=route):
                    result = client.get(route, headers={"Authorization": "Bearer test"})
                    payload = result.get_json()
                    self.assertEqual(result.status_code, 200, payload)
                    if route.startswith("/evaluate"):
                        self.assertEqual(len(payload["models"]["ensemble"]["predictions"]), 10)
                    else:
                        self.assertEqual(len(payload["predictions"]), 7)
        models = p._build_ml_models()
        self.assertIn("linear_regression", models)
        for name, available in p.optional_model_availability().items():
            self.assertEqual(name.lower() in models, available)

    def test_optional_models_are_discovered_and_missing_providers_fail_before_fetch(self):
        client = api.app.test_client()
        self.assertEqual(client.get("/predict/models").status_code, 401)
        headers = {"Authorization": "Bearer test"}
        with patch.object(api, "verify_clerk_token", return_value={"sub": "forecast-test"}), \
                patch.object(p, "LIGHTGBM_AVAILABLE", False), patch.object(p, "CATBOOST_AVAILABLE", False), \
                patch.object(api.yf, "Ticker") as ticker:
            self.assertEqual(client.get("/predict/models", headers=headers).get_json(),
                             {"optionalModels": {"LightGBM": False, "CatBoost": False}})
            for model in ("LightGBM", "CatBoost"):
                self.assertEqual(client.get(f"/predict/{model}/TEST", headers=headers).status_code, 503)
            ticker.assert_not_called()
            with patch.object(p, "CATBOOST_AVAILABLE", True):
                self.assertTrue(client.get("/predict/models", headers=headers).get_json()["optionalModels"]["CatBoost"])

    def test_mm05_volume_only_affects_subsequent_sessions(self):
        data = bars()
        revised = data.copy()
        revised.iloc[-1, 4] *= 5
        frame = p._build_long_frame(revised, "TEST")
        pd.testing.assert_frame_equal(frame, p._build_long_frame(data, "TEST"))
        future = p._build_future_exogenous(frame, [data.index[-1] + pd.Timedelta(days=1)], revised)
        for window in [5, 20]:
            col = f"volume_ratio_{window}"
            self.assertAlmostEqual(frame[col].iloc[-1], data.Volume.iloc[-2] / data.Volume.iloc[-window-1:-1].mean())
            self.assertAlmostEqual(future[col].iloc[0], revised.Volume.iloc[-1] / revised.Volume.tail(window).mean())

    def test_mm06_later_close_cannot_change_earlier_ensemble(self):
        data = bars()
        with patch.object(p, "_load_canonical_ohlcv", return_value=data), \
                patch.object(p, "_build_ml_models", side_effect=lambda: {"linear_regression": p.LinearRegression()}), \
                patch.object(p, "_ensemble_weights_from_recent_cv", wraps=p._ensemble_weights_from_recent_cv) as weights:
            baseline = p.rolling_window_backtest("TEST", test_days=10)
            p._CACHE.clear()
            data.iloc[-1, 3] += 10
            revised = p.rolling_window_backtest("TEST", test_days=10)
        self.assertNotEqual(baseline["actuals"][-1], revised["actuals"][-1])
        self.assertEqual([len(c.args[0]) for c in weights.call_args_list], [140, 140])
        self.assertEqual(baseline["models"]["ensemble"]["predictions"], revised["models"]["ensemble"]["predictions"])

    def test_mm07_route_preserves_validation_weights(self):
        breakdown = {"linear_regression": np.full(7, 100.0), "random_forest": np.full(7, 200.0)}
        with patch.object(p, "_load_canonical_ohlcv", return_value=bars()), \
                patch.object(api.yf, "Ticker") as ticker, \
                patch.object(api, "verify_clerk_token", return_value={"sub": "forecast-test"}), \
                patch.object(p, "ensemble_predict") as predict:
            ticker.return_value.info = {"symbol": "TEST"}
            for first, expected in [(0.9, 110), (0.1, 190)]:
                weights = {"linear_regression": first, "random_forest": 1 - first}
                predict.return_value = p._compute_weighted_ensemble(breakdown, weights), breakdown
                res = api.app.test_client().get("/predict/ensemble/TEST", headers={"Authorization": "Bearer test"})
                self.assertEqual(res.status_code, 200, res.get_json())
                self.assertEqual(res.get_json()["recentPredicted"], expected)
                self.assertEqual(res.get_json()["ensembleMethod"], "weighted_average")

    def test_mm08_forecasts_are_compared_to_the_last_observed_close(self):
        actual = np.array([100., 101., 102.])
        below_market = np.array([90., 91., 92.])
        self.assertEqual(p._evaluation_metrics(actual, below_market)["directional_accuracy"], 0)
        self.assertEqual(p.calculate_trading_returns(below_market, actual)["num_trades"], 0)
        above_market = np.array([110., 109., 108.])
        self.assertEqual(p._evaluation_metrics(actual, above_market)["directional_accuracy"], 100)
        self.assertEqual(p.calculate_trading_returns(above_market, actual)["final_value"], 10200)

    def test_mm08_first_scored_day_uses_the_last_training_close(self):
        actual = np.array([100., 100.])
        forecast = np.array([99., 100.])
        self.assertEqual(p._evaluation_metrics(actual, forecast, prior_close=90)["directional_accuracy"], 100)
        result = p.calculate_trading_returns(forecast, actual, prior_close=90)
        self.assertEqual(result["num_trades"], 1)
        self.assertEqual(result["portfolio_values"], [11111.11, 11111.11])
        self.assertEqual(result["total_return"], result["buy_hold_return"])

    def test_mm15_preserve_large_move_and_withhold_unusable_last_bar(self):
        import data_fetcher
        data = bars(395)
        data.iloc[-1, 3] = 500
        with patch.object(data_fetcher, "get_stock_data_with_fallback", return_value=data):
            frame = p.create_dataset("TEST")
        self.assertEqual(frame.index[-1], data.index[-1])
        self.assertEqual(frame.Close.iloc[-1], 500)
        self.assertIn(data.index[-1], frame.attrs["outlier_sessions"])
        self.assertGreater(p.get_future_prediction_dates(frame, 1)[0], data.index[-1])
        for invalid in [0, np.nan, np.inf]:
            data.iloc[-1, 3] = invalid
            self.assertIsNone(data_fetcher.validate_and_clean_data(data))
            self.assertEqual(p.get_future_prediction_dates(data, 1), [])

    def test_mm16_preview_length_does_not_change_a_one_day_view(self):
        import portfolio_optimization_service as optimization
        for length in [1, 3, 7]:
            snapshot = {"recentClose": 100, "recentPredicted": 100.1, "confidence": 85,
                        "predictions": [{"predictedClose": 100.1}] * length}
            with patch.object(p, "get_prediction_snapshot", return_value=snapshot):
                views, *_ = optimization._build_prediction_views(["TEST"], use_predictions=True)
            self.assertAlmostEqual(views["TEST"], 0.252)

    def test_mm17_explanation_uses_exact_scored_model_row_and_refit_background(self):
        data = bars()
        with patch.object(p, "_load_canonical_ohlcv", return_value=data), \
                patch.object(p, "_build_ml_models", side_effect=lambda: {"linear_regression": p.LinearRegression()}), \
                patch.object(p, "_summarize_shap_explainability", wraps=p._summarize_shap_explainability) as explain:
            result = p.rolling_window_backtest("TEST", test_days=10, retrain_frequency=5,
                                               max_train_rows=90, fast_mode=False)
        name, model, background, latest = explain.call_args.args
        scored = result["models"][name]
        self.assertIn("explainability", scored)
        self.assertEqual(round(model.predict(latest)[0], 2), scored["predictions"][-1])
        self.assertAlmostEqual(latest["lag1"].iloc[0], data.Close.iloc[-2])
        # Last refit ends at session 145. Its last training row uses close 144.
        self.assertAlmostEqual(background["lag1"].iloc[-1], data.Close.iloc[143])
        self.assertEqual(len(background), 90 - 20)

    def test_mm18_live_confidence_is_bounded_and_scale_invariant(self):
        from api_handlers_market_data import predict_ensemble_handler
        from unittest.mock import Mock
        scores = []
        for scale in (1, 100):
            breakdown = {"linear_regression": np.full(7, 100 * scale), "random_forest": np.full(7, 200 * scale)}
            parts = {"df": bars(), "ensemble_preds": np.full(7, 110 * scale),
                     "individual_preds": breakdown, "recent_close": 150 * scale}
            res = predict_ensemble_handler(
                "TEST", request_obj=None, yf_module=Mock(), jsonify_fn=lambda data: data,
                live_ensemble_signal_components_fn=lambda _: parts, future_prediction_dates_fn=p.get_future_prediction_dates,
            )
            scores.append(res["confidence"])
            self.assertEqual(scores[-1], p.confidence_from_model_breakdown(breakdown, 150 * scale))
        self.assertTrue(0 <= scores[0] <= 100)
        self.assertEqual(scores[0], scores[1])
