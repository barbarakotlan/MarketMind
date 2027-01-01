# 📚 MarketMind API Documentation

**Version:** 1.0.0  
**Base URL:** `http://localhost:5001`  
**Protocol:** HTTP/REST  
**Format:** JSON

> This file documents the current internal/app-facing backend routes.
>
> MarketMind Public API v1 and v2 are separate private-beta contracts served under:
> - `/api/public/v1/*`
> - `/api/public/v2/*`
> - `/api/public/docs`
> - `/api/public/openapi/v1.yaml`
> - `/api/public/openapi/v2.yaml`
>
> Do not treat the internal routes below as the public developer contract.

---

## 📑 Table of Contents

1. [Stock Data](#stock-data)
2. [Predictions](#predictions)
3. [Model Evaluation](#model-evaluation)
4. [Company Fundamentals](#company-fundamentals)
5. [Paper Trading](#paper-trading)
6. [Forex](#forex)
7. [Cryptocurrency](#cryptocurrency)
8. [Commodities](#commodities)
9. [Watchlist](#watchlist)
10. [News](#news)
11. [Error Handling](#error-handling)

---

## 📊 Stock Data

### Get Stock Information

```http
GET /stock/<ticker>
```

**Description:** Retrieve current stock information and price

**Parameters:**
- `ticker` (string, path, required): Stock ticker symbol (e.g., "AAPL", "TSLA")

**Response:** `200 OK`
```json
{
  "symbol": "AAPL",
  "companyName": "Apple Inc.",
  "currentPrice": 175.43,
  "previousClose": 174.23,
  "change": 1.20,
  "changePercent": 0.69,
  "marketCap": 2876543210000,
  "volume": 54321098,
  "dayHigh": 176.89,
  "dayLow": 174.12
}
```

**Errors:**
- `404`: Stock ticker not found
- `500`: Server error

---

### Get Chart Data

```http
GET /chart/<ticker>
```

**Description:** Retrieve historical price data for charting

**Parameters:**
- `ticker` (string, path, required): Stock ticker symbol

**Response:** `200 OK`
```json
{
  "symbol": "AAPL",
  "dates": ["2024-01-01", "2024-01-02", ...],
  "prices": [175.23, 176.45, ...],
  "volumes": [54321098, 62345678, ...]
}
```

---

## 🔮 Predictions

These app routes require a signed-in user with prediction access. See [forecast inputs and evaluation](DATA_SPECS.md) for the training windows, model weights and timing assumptions.

### Predict Stock Price (Single Model)

```http
GET /predict/models
GET /predict/<model>/<ticker>
```

The model discovery route returns `optionalModels` with boolean flags for `LightGBM` and `CatBoost`. The default classical routes are `LinReg`, `RandomForest`, `GradientBoosting` and `XGBoost`. The separate `LSTM` and `Transformer` routes require the deep learning runtime.

A successful response includes `symbol`, `companyName`, `recentDate`, `recentClose`, `recentPredicted` and `predictions`. The seven entries contain a US exchange session date in `YYYY-MM-DD` format and a numeric `predictedClose`. The first predicted close equals `recentPredicted`.

### Predict Stock Price (Ensemble)

```http
GET /predict/ensemble/<ticker>
```

The ensemble returns the same seven-session fields, plus the following values.

| Field | Meaning |
| --- | --- |
| `modelsUsed` | Available components from `auto_arima`, `linear_regression`, `random_forest`, `gradient_boosting`, `xgboost`, `lightgbm` and `catboost` |
| `modelBreakdown` | Seven prices for each model in the same order as the forecast dates |
| `ensembleMethod` | `weighted_average`, normally weighted by inverse recent MAE, with equal weights if calibration fails |
| `confidence` | Next-session model agreement score, bounded to 55–95. It measures dispersion and cannot estimate the probability of a correct forecast. |

Missing history returns HTTP 404. An unavailable optional provider, incomplete forecast or incomplete session calendar returns HTTP 503.

---

## 📈 Model Evaluation

### Backtest Model Performance

```http
GET /evaluate/<ticker>?test_days=60&fast_mode=true
```

The backtest scores one-session forecasts. Each step uses the preceding observed close. Ensemble calibration uses only data before the test window.

| Query parameter | Default and behavior |
| --- | --- |
| `test_days` | 60 observed sessions, minimum 5 |
| `fast_mode` | True. Set to false for deep evaluation. |
| `retrain_frequency` | 10 sessions in fast mode, 5 in deep mode, minimum 1 |
| `max_train_rows` | 450 in fast mode, uncapped in deep mode, minimum 21 if supplied |
| `include_explanations` | Off in fast mode, on in deep mode. Overrides the default when supplied. |

Invalid numeric windows return HTTP 400. Insufficient history returns HTTP 404. A successful response includes the following fields.

- `ticker`, `featureSpecVersion`, `test_period` and `evaluationOptions` identify the run.
- `dates`, `actuals` and each model’s `predictions` are aligned by session.
- `models` includes the ensemble, each component and two naive benchmarks. Each entry contains `metrics` with `mae`, `rmse`, `mape`, `r_squared` and `directional_accuracy`. Supported models may include SHAP `explainability` with `global_top_features` and `latest_prediction_contributors`.
- `best_model` is the model with the lowest unrounded MAPE.
- `returns` describes a simulated ensemble strategy. Its `outperformance` is measured in percentage points against buy-and-hold, before transaction costs.

---

## 🏢 Company Fundamentals

### Get Company Fundamentals

```http
GET /fundamentals/<ticker>
```

**Description:** Retrieve 40+ fundamental financial metrics for a company

**Parameters:**
- `ticker` (string, path, required): Stock ticker symbol

**Response:** `200 OK`
```json
{
  "symbol": "AAPL",
  "company_info": {
    "name": "Apple Inc.",
    "sector": "Technology",
    "industry": "Consumer Electronics",
    "country": "United States",
    "description": "Apple Inc. designs, manufactures..."
  },
  "market_data": {
    "market_cap": 2876543210000,
    "current_price": 175.43,
    "52_week_high": 182.34,
    "52_week_low": 142.56,
    "beta": 1.23
  },
  "valuation": {
    "pe_ratio": 28.45,
    "peg_ratio": 2.34,
    "price_to_book": 45.67,
    "price_to_sales": 7.89,
    "ev_to_revenue": 6.78,
    "ev_to_ebitda": 22.34
  },
  "profitability": {
    "profit_margin": 25.31,
    "operating_margin": 30.12,
    "gross_margin": 43.26,
    "roa": 22.45,
    "roe": 147.35
  },
  "financial_performance": {
    "revenue": 394328000000,
    "revenue_growth": 7.8,
    "earnings_per_share": 6.13,
    "quarterly_earnings_growth": 11.2,
    "quarterly_revenue_growth": 8.6
  },
  "dividends": {
    "dividend_rate": 0.96,
    "dividend_yield": 0.52,
    "payout_ratio": 15.23
  }
}
```

---

## 💼 Paper Trading

### Get Portfolio

```http
GET /paper/portfolio
```

**Description:** Get current paper trading portfolio summary and positions

**Response:** `200 OK`
```json
{
  "cash": 85432.10,
  "totalValue": 104567.89,
  "totalProfitLoss": 4567.89,
  "totalProfitLossPercent": 4.57,
  "positions": [
    {
      "ticker": "AAPL",
      "shares": 50,
      "avgPrice": 170.45,
      "currentPrice": 175.43,
      "totalCost": 8522.50,
      "currentValue": 8771.50,
      "profitLoss": 249.00,
      "profitLossPercent": 2.92
    }
  ]
}
```

---

### Buy Stocks

```http
POST /paper/buy
```

**Description:** Buy stocks in paper trading portfolio

**Request Body:**
```json
{
  "ticker": "AAPL",
  "shares": 10
}
```

**Response:** `200 OK`
```json
{
  "message": "Successfully bought 10 shares of AAPL at $175.43",
  "transaction": {
    "type": "BUY",
    "ticker": "AAPL",
    "shares": 10,
    "price": 175.43,
    "total": 1754.30,
    "timestamp": "2024-11-14T10:30:00Z"
  },
  "portfolio": {
    "cash": 83677.80,
    "totalValue": 104567.89
  }
}
```

**Errors:**
- `400`: Invalid request (missing ticker/shares, insufficient funds)
- `500`: Server error

---

### Sell Stocks

```http
POST /paper/sell
```

**Description:** Sell stocks from paper trading portfolio

**Request Body:**
```json
{
  "ticker": "AAPL",
  "shares": 5
}
```

**Response:** `200 OK`
```json
{
  "message": "Successfully sold 5 shares of AAPL at $175.43",
  "transaction": {
    "type": "SELL",
    "ticker": "AAPL",
    "shares": 5,
    "price": 175.43,
    "total": 877.15,
    "timestamp": "2024-11-14T11:45:00Z"
  },
  "portfolio": {
    "cash": 84554.95,
    "totalValue": 104567.89
  }
}
```

**Errors:**
- `400`: Invalid request (missing ticker/shares, insufficient shares)

---

### Get Trade History

```http
GET /paper/history
```

**Description:** Get all paper trading transactions

**Response:** `200 OK`
```json
{
  "history": [
    {
      "type": "BUY",
      "ticker": "AAPL",
      "shares": 10,
      "price": 170.45,
      "total": 1704.50,
      "timestamp": "2024-11-10T14:20:00Z"
    },
    {
      "type": "SELL",
      "ticker": "TSLA",
      "shares": 5,
      "price": 245.67,
      "total": 1228.35,
      "timestamp": "2024-11-12T09:15:00Z"
    }
  ]
}
```

---

### Reset Portfolio

```http
POST /paper/reset
```

**Description:** Reset paper trading portfolio to initial state ($100,000 cash)

**Response:** `200 OK`
```json
{
  "message": "Portfolio reset successfully",
  "portfolio": {
    "cash": 100000.00,
    "totalValue": 100000.00,
    "positions": []
  }
}
```

---

## 💱 Forex

### Convert Currency

```http
GET /forex/convert?from=USD&to=EUR
```

**Description:** Get real-time foreign exchange rate

**Query Parameters:**
- `from` (string, required): Source currency code (e.g., "USD")
- `to` (string, required): Target currency code (e.g., "EUR")

**Response:** `200 OK`
```json
{
  "from": "USD",
  "to": "EUR",
  "rate": 0.9234,
  "timestamp": "2024-11-14T15:30:00Z",
  "bidPrice": 0.9232,
  "askPrice": 0.9236
}
```

---

### Get Currency List

```http
GET /forex/currencies
```

**Description:** Get list of supported currencies

**Response:** `200 OK`
```json
{
  "currencies": [
    {"code": "USD", "name": "US Dollar"},
    {"code": "EUR", "name": "Euro"},
    {"code": "GBP", "name": "British Pound"},
    {"code": "JPY", "name": "Japanese Yen"}
  ]
}
```

---

## ₿ Cryptocurrency

### Convert Cryptocurrency

```http
GET /crypto/convert?from=BTC&to=USD
```

**Description:** Get real-time cryptocurrency exchange rate

**Query Parameters:**
- `from` (string, required): Crypto symbol (e.g., "BTC")
- `to` (string, required): Target currency (e.g., "USD")

**Response:** `200 OK`
```json
{
  "from": "BTC",
  "to": "USD",
  "rate": 43250.50,
  "timestamp": "2024-11-14T15:30:00Z",
  "change24h": 2.34,
  "changePercent24h": 0.054
}
```

---

### Get Crypto List

```http
GET /crypto/list
```

**Description:** Get list of popular cryptocurrencies

**Response:** `200 OK`
```json
{
  "cryptocurrencies": [
    {"symbol": "BTC", "name": "Bitcoin"},
    {"symbol": "ETH", "name": "Ethereum"},
    {"symbol": "ADA", "name": "Cardano"}
  ]
}
```

---

## 🌾 Commodities

### Get Commodity Price

```http
GET /commodities/price/CL=F?period=1mo
```

**Description:** Get commodity futures price and history

**Parameters:**
- `commodity` (string, path, required): Commodity futures ticker (e.g., "CL=F" for Crude Oil)
- `period` (string, query, optional, default: "1mo"): Time period (1d, 5d, 1mo, 3mo, 1y)

**Response:** `200 OK`
```json
{
  "code": "CL=F",
  "name": "Crude Oil",
  "full_name": "WTI Crude Oil Futures",
  "current_price": 78.45,
  "previous_price": 77.89,
  "price_change": 0.56,
  "price_change_percent": 0.72,
  "unit": "USD per barrel",
  "date": "2024-11-14",
  "category": "Energy",
  "icon": "🛢️",
  "history": [
    {"date": "2024-10-15", "price": 76.23},
    {"date": "2024-10-16", "price": 77.12}
  ]
}
```

---

### Get Commodities List

```http
GET /commodities/list
```

**Description:** Get list of available commodities

**Response:** `200 OK`
```json
{
  "commodities": [
    {
      "code": "CL=F",
      "name": "Crude Oil",
      "full_name": "WTI Crude Oil Futures",
      "category": "Energy",
      "unit": "USD per barrel",
      "icon": "🛢️"
    }
  ]
}
```

---

### Get All Commodities by Category

```http
GET /commodities/all
```

**Description:** Get all commodity prices grouped by category

**Response:** `200 OK`
```json
{
  "Energy": [
    {
      "code": "CL=F",
      "name": "Crude Oil",
      "current_price": 78.45,
      "price_change_percent": 0.72
    }
  ],
  "Metals": [...],
  "Agriculture": [...]
}
```

---

## ⭐ Watchlist

### Get Watchlist

```http
GET /watchlist
```

**Description:** Get all tickers in watchlist

**Response:** `200 OK`
```json
{
  "watchlist": ["AAPL", "TSLA", "GOOGL", "MSFT"]
}
```

---

### Add to Watchlist

```http
POST /watchlist
```

**Description:** Add ticker to watchlist

**Request Body:**
```json
{
  "ticker": "AAPL"
}
```

**Response:** `200 OK`
```json
{
  "message": "AAPL added to watchlist",
  "watchlist": ["AAPL", "TSLA", "GOOGL", "MSFT"]
}
```

---

### Remove from Watchlist

```http
DELETE /watchlist/<ticker>
```

**Description:** Remove ticker from watchlist

**Parameters:**
- `ticker` (string, path, required): Stock ticker to remove

**Response:** `200 OK`
```json
{
  "message": "AAPL removed from watchlist",
  "watchlist": ["TSLA", "GOOGL", "MSFT"]
}
```

---

## 📰 News

### Get Market News

```http
GET /news
```

**Description:** Get latest financial market news

**Response:** `200 OK`
```json
{
  "articles": [
    {
      "title": "Market Update: S&P 500 Reaches New High",
      "description": "Stock markets rallied today...",
      "url": "https://example.com/article",
      "source": "Financial Times",
      "publishedAt": "2024-11-14T14:30:00Z",
      "image": "https://example.com/image.jpg"
    }
  ]
}
```

---

## ⚠️ Error Handling

All endpoints follow consistent error response format:

### Error Response Structure

```json
{
  "error": "Error message describing what went wrong"
}
```

### HTTP Status Codes

- `200 OK`: Request successful
- `400 Bad Request`: Invalid request parameters
- `404 Not Found`: Resource not found
- `500 Internal Server Error`: Server error

### Common Errors

**Invalid Ticker:**
```json
{
  "error": "Stock ticker not found"
}
```

**Missing Parameters:**
```json
{
  "error": "Missing required parameter: ticker"
}
```

**Insufficient Funds:**
```json
{
  "error": "Insufficient funds to complete purchase"
}
```

**Data Unavailable:**
```json
{
  "error": "No historical data available"
}
```

---

## 🔐 Authentication

**Current Version:** Hybrid mode
- Public market-data endpoints are open
- User-data endpoints require `Authorization: Bearer <Clerk session token>`

**Implemented Protected Areas:** watchlist, paper trading, notifications, prediction portfolio routes.

---

## 📝 Rate Limiting

**Current Version:** No rate limiting (development mode)

**Future:** Rate limits will be implemented:
- 100 requests per minute per IP
- 1000 requests per hour per IP

---

## 🌐 CORS

Cross-Origin Resource Sharing (CORS) is enabled for all origins in development mode.

---

## 📞 Support

For API support and questions:
- **GitHub Issues:** [bjk2023/MarketMind](https://github.com/bjk2023/MarketMind)
- **Documentation:** See README.md

---

**Last Updated:** November 14, 2024  
**API Version:** 1.0.0  
**License:** MIT
