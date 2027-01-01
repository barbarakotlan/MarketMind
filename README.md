<div align="center">

<img src="./frontend/public/marketmindlogo.png" alt="MarketMind" width="150">

# MarketMind

**Learn how markets work. Put forecasts to the test.**

An open-source workspace for market research, forecasting and paper trading.

[**Watch the 60-second film**](https://youtu.be/0USu8dRtBpk) &nbsp;·&nbsp; [**Try the demo**](https://taz33m.github.io/MarketMind/) &nbsp;·&nbsp; [**Connect your agent**](https://taz33m.github.io/MarketMind/#agent) &nbsp;·&nbsp; [**Get the release**](https://github.com/barbarakotlan/MarketMind/releases/latest)

[![Backend checks](https://github.com/barbarakotlan/MarketMind/actions/workflows/backend-deterministic-checks.yml/badge.svg?branch=main)](https://github.com/barbarakotlan/MarketMind/actions/workflows/backend-deterministic-checks.yml)
[![Frontend checks](https://github.com/barbarakotlan/MarketMind/actions/workflows/frontend-checks.yml/badge.svg?branch=main)](https://github.com/barbarakotlan/MarketMind/actions/workflows/frontend-checks.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-6cc0e5.svg)](./LICENSE)

<a href="https://youtu.be/0USu8dRtBpk"><img src="./docs/media/film-loop.webp" alt="MarketMindAI is asked what would break a bullish NVDA thesis, checks its sources, and writes a memo that says what would prove it wrong. Select to watch the film." width="100%"></a>

<sub>Select the preview to watch the 60-second film. Prices, headlines and AI text in it are simulated.</sub>

</div>

## Try it in a minute

1. [Open the forecast](https://taz33m.github.io/MarketMind/#forecasts) and choose a model. Compare its seven-session path with the ensemble. The demo uses simulated data and needs no sign-in.
2. [Work through the calculation](https://taz33m.github.io/MarketMind/#agent). If one model has a 30% weight and its estimate rises by $10, how far should the ensemble move? Check your answer in the lesson or take the question to your assistant.
3. [Test the real models against a simple baseline](./docs/benchmarks/README.md). Across 300 historical one-session forecasts, repeating the last close had **1.25%** average absolute percentage error. The ensemble had **1.49%**. The data, predictions and scoring code are included.

[Run the full app locally](#run-it-locally) to use live market data or [download the offline tools](#connect-your-agent) to keep learning without a server.

## What you can do

| Area | What it covers |
|---|---|
| **Research** | Search and screen stocks, then read fundamentals, SEC filings and news. MarketMindAI answers questions using that context and drafts investment memos, each with a "What Would Change My Mind" section. |
| **Forecast** | Get a seven-session forecast blended from several models, with every model's own prediction shown beside it. |
| **Evaluate** | Test one-session forecasts against past closes and explore which inputs influenced each supported model. |
| **Paper trade** | Practice with stocks, options and prediction markets, set alerts, and get rebalancing suggestions. |
| **Follow markets** | Track macro data, forex, crypto and commodities. |

<table>
  <tr>
    <td width="50%"><img src="./docs/media/dashboard.webp" alt="Dashboard with market prices, portfolio summary and headlines"><br><sub>Dashboard</sub></td>
    <td width="50%"><img src="./docs/media/optimizer.webp" alt="Rebalancing suggestions with target weights for each holding"><br><sub>Portfolio rebalancing</sub></td>
  </tr>
  <tr>
    <td><img src="./docs/media/markets.webp" alt="A prediction market comparing market odds with model odds"><br><sub>Market odds against model odds</sub></td>
    <td><img src="./docs/media/options.webp" alt="Options chain with calls and puts"><br><sub>Options chain</sub></td>
  </tr>
</table>

<sub>Screens show simulated data.</sub>

## Connect your agent

[Try a question in your browser](https://taz33m.github.io/MarketMind/#agent) with simulated data, or choose **Connect tools** for guided setup.

Give your AI assistant MarketMind's forecasts and lessons through a local MCP server, or use the same tools from the command line. The kit covers six simulated stocks and works offline with Node.js 20 or later. It needs no account or API key.

Download **MarketMind-Agent-v1.0.0.zip** from the [release assets](https://github.com/barbarakotlan/MarketMind/releases/latest). Extract it and open a terminal in the folder containing `dist`.

```sh
node dist/marketmind.cjs --version
node dist/marketmind.cjs compare NVDA AMD
node dist/marketmind.cjs learn ensemble NVDA
node dist/marketmind.cjs setup    # prints the MCP configuration for your assistant
```

The same executable runs the CLI and the local MCP server. The skill is in `skills/marketmind`. The [agent guide](./packages/agent/README.md) covers assistant setup, every tool, and optional access to a live MarketMind server.

## How it works

```mermaid
flowchart LR
    UI["React app"] -->|"Clerk token"| API["Flask API"]
    Agent["Agent kit<br>CLI and MCP"] -.->|"optional API key"| API
    API --> Forecast["Forecasting<br>and backtests"]
    API --> AI["MarketMindAI<br>and memos"]
    API --> Paper["Paper trading<br>and optimizer"]
    API --> Data["Market data, news,<br>filings, macro"]
    Paper --> DB[("PostgreSQL")]
```

**Forecasts weighted by recent error.** The ensemble blends AutoARIMA, linear regression, random forest, gradient boosting and XGBoost, and adds LightGBM and CatBoost when they are installed. Lower recent one-step error earns more weight. If calibration fails, available models receive equal weights. See [`prediction_service.py`](./backend/prediction_service.py).

**How to read the results.** Agreement measures how closely models predict the next close. They can agree and still be wrong. Backtests freeze weights before the test window and score one session at a time. Simulated returns assume fills at the observed close without fees or slippage. See the [methodology and limitations](./docs/backend/DATA_SPECS.md).

**One boundary for outside data.** The browser only talks to the Flask API, which handles every market data provider. API keys stay on the server.

**User data kept separate.** The backend verifies each session token and checks permissions before touching user data. Production refuses to start without PostgreSQL.

**Checked on every relevant change.** CI runs tests, linting, dependency audits, database migrations, a production image build and secret scanning. See the [quality gates](./docs/operations/QUALITY_GATES.md).

| Layer | Built with |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS, Chart.js |
| Backend | Python 3.12, Flask, SQLAlchemy, Alembic |
| Forecasting | scikit-learn, XGBoost, StatsForecast, MLForecast, SHAP |
| Portfolio | PyPortfolioOpt: Black-Litterman, maximum Sharpe, minimum volatility, hierarchical risk parity |
| Testing | unittest, Vitest, Playwright |

## Run it locally

You need Python 3.12 and Node.js 24 or later. On macOS, XGBoost also needs `brew install libomp`.

**1. Get the code and create the environment files**

```sh
git clone https://github.com/barbarakotlan/MarketMind.git
cd MarketMind
cp .env.example .env
cp frontend/.env.example frontend/.env
```

To run without a Clerk account, change or add these values. The backend rejects this mode in production.

```sh
# .env
AUTH_MODE=local
LOCAL_AUTH_USER_ID=local_development_user
LOCAL_AUTH_TOKEN=marketmind-local-development

# frontend/.env
VITE_AUTH_MODE=local
VITE_LOCAL_AUTH_USER_ID=local_development_user
VITE_LOCAL_AUTH_TOKEN=marketmind-local-development
```

**2. Start the backend**

```sh
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python api.py
```

**3. Start the frontend in a second terminal**

```sh
cd frontend
npm ci
npm start
```

Open [the app](http://localhost:3000) and choose **Predictions**. Try AAPL when market data is available. The [readiness check](http://localhost:5001/readyz) should report `ready`. AI chat and saved memos require additional configuration.

<details>
<summary><b>API keys and configuration</b></summary>

<br>

Add keys for the features you want to use. [`.env.example`](./.env.example) documents every setting.

| Setting | Used for |
|---|---|
| `FINNHUB_API_KEY` | Market news |
| `ALPHA_VANTAGE_API_KEY` | Selected market and reference data |
| `OPENROUTER_API_KEY` | MarketMindAI answers and memos. Memos also need `DATABASE_URL`. |
| `CLERK_JWKS_URL`, `VITE_CLERK_PUBLISHABLE_KEY` | Hosted sign-in |
| `PERSISTENCE_MODE`, `DATABASE_URL` | Storage. Local development defaults to JSON files; production requires `postgres`. |
| `CORS_ORIGINS`, `FLASK_SECRET_KEY` | Deployment security |

Never commit `.env` files. Follow the [deployment checklist](./docs/operations/PRODUCTION_DEPLOYMENT_CHECKLIST.md) before hosting MarketMind.

</details>

<details>
<summary><b>Run the checks</b></summary>

<br>

After creating the backend virtual environment, run these checks from the repository root.

```sh
backend/.venv/bin/pip install -r backend/requirements-dev.txt
PYTHON_BIN=backend/.venv/bin/python bash backend/run_deterministic_backend_checks.sh
backend/.venv/bin/python docs/benchmarks/verify.py
(cd frontend && npm ci && npx playwright install chromium)
bash frontend/run_frontend_checks.sh
(cd frontend && npm run test:e2e)
(cd packages/client && npm ci && npm run check)
(cd packages/agent && npm ci && npm test)
```

</details>

<details>
<summary><b>Find your way around the code</b></summary>

<br>

| Path | Contents |
|---|---|
| [`frontend/src/App.jsx`](./frontend/src/App.jsx) | Page routing |
| [`frontend/src/config/api.js`](./frontend/src/config/api.js) | Every backend URL the frontend uses |
| [`backend/api.py`](./backend/api.py) | Flask entry point and route registration |
| [`backend/tests/`](./backend/tests/) | Backend tests |
| [`packages/agent/`](./packages/agent/) | Agent CLI, MCP server and skill |
| [`packages/client/`](./packages/client/) | Typed client for the public API |

To learn the codebase, follow one feature from its page component through `api.js` to its Flask handler.

</details>

## Documentation

[Historical results](./docs/benchmarks/README.md) · [API reference](./docs/backend/API_DOCUMENTATION.md) · [Model data](./docs/backend/DATA_SPECS.md) · [Agent guide](./packages/agent/README.md) · [Quality gates](./docs/operations/QUALITY_GATES.md) · [Deployment](./docs/operations/PRODUCTION_DEPLOYMENT_CHECKLIST.md) · [Roadmap](./docs/product/PRODUCTION_ROADMAP.md) · [All docs](./docs/README.md)

## About

MarketMind began as an open source course project at Rensselaer Polytechnic Institute and was developed over two semesters.

**Lead engineer:** [Tazeem M.](https://github.com/Taz33m)

Released under the [MIT License](./LICENSE). Please follow the [code of conduct](./CODE_OF_CONDUCT.md) when taking part.

<sub>MarketMind is for research and education. Its forecasts and simulated results are not investment advice and do not guarantee future performance.</sub>
