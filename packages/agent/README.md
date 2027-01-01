# Connect your agent

Try a short MarketMind lesson or compare two forecasts with **Node.js 20+**.
The demo runs locally with six simulated stocks. No account, Python, database,
model download, API key or MarketMind server is required. The assistant
itself is optional and may have its own service requirements.

## Start with the standalone kit

Download **MarketMind-Agent-v1.0.0.zip** from the [release assets](https://github.com/barbarakotlan/MarketMind/releases/latest). It contains the CLI, local MCP server and skill. Extract it into a permanent folder, open a terminal in the folder containing `dist` and run

```sh
node dist/marketmind.cjs --version
node dist/marketmind.cjs learn ensemble NVDA
node dist/marketmind.cjs compare NVDA AMD
node dist/marketmind.cjs evaluate NVDA
```

The version should read `1.0.0`. In the lesson, a $10 increase in the XGBoost estimate moves the weighted price by $3 because its weight is 30%. [Try the same lesson in your browser](https://taz33m.github.io/MarketMind/#agent).

**Try this first.** In the NVDA backtest, which strategy misses the closing
price by fewer dollars on average? Does it also call the direction more often?
Use the two columns to explain why you might prefer different strategies for
different questions.

If you are starting from a source checkout, run these commands from the
repository root first. Only the build needs npm dependencies.

```sh
cd packages/agent
npm ci
npm test
```

To install the short `marketmind` command, run `npm pack` in the source package
and then `npm install -g ./marketmind-agent-1.0.0.tgz`. The packed executable
includes the API client, MCP server and simulated data. The kit works without
global installation.

## Connect a local assistant

For Codex or Claude Code, use **Connect tools** in the [browser demo](https://taz33m.github.io/MarketMind/#agent) to copy a guided setup request or a manual command. To configure another local assistant, follow these steps.

1. Run `node dist/marketmind.cjs setup`. It prints a configuration with the absolute paths on your computer and changes no settings.
2. Merge the `marketmind` entry into your host's existing `mcpServers` map. For hosts with different config formats, copy the command and argument list into their local **stdio** server settings. Restart the connection. The host starts the server itself. Running `mcp` manually waits for protocol input.
3. For hosts that support agent skills, copy the included `skills/marketmind` folder into the host's skills directory. For Codex, use `$CODEX_HOME/skills/marketmind` or `~/.codex/skills/marketmind` with the default location. If using the skill without MCP, install the short CLI or tell your assistant where you extracted the kit.
4. Ask “Use MarketMind to teach me ensemble weights with NVDA. Let me try the exercise before you reveal the answer.” Then try “Compare AMD and NVDA. What would you need to measure the accuracy of these forecasts?”

This server uses local standard input and output. Web-only connectors that
require a hosted URL cannot connect directly. A host may send results to its
AI provider. The skill guides interpretation and needs no separate service.

## Reference

| CLI after `node dist/marketmind.cjs` | MCP tool | Arguments |
| --- | --- | --- |
| `learn returns AAPL` | `marketmind_learn` | `topic` of returns, ensemble or backtest, optional `symbol` defaults to NVDA |
| `quote TSLA` | `marketmind_quote` | `symbol` |
| `forecast META` | `marketmind_forecast` | `symbol` |
| `compare NVDA AMD AAPL` | `marketmind_compare` | `symbols` array of 2–5 distinct tickers |
| `evaluate NFLX` | `marketmind_evaluate` | `symbol` |

Append `--json` to any of these five CLI commands for the same structured
result as MCP. Failures exit nonzero and write to stderr. Run `--help` for
the command list.

## What the demo measures

The fixed October 31, 2025 snapshot comes from the simulated
[MarketMind dashboard](https://taz33m.github.io/MarketMind/).
It contains 26 closes per symbol, seven projected sessions and five weighted
end estimates. It does not download prices or train models. The displayed
change can differ slightly from a return recomputed using rounded closes.

The rolling exercise uses the final 20 sessions. For each one it predicts
the next close from the previous five closes' mean, or by adding the prior
five-session average daily dollar change to the last close. It rounds each
estimate to cents and scores the absolute miss and direction relative to
the previous close. For the actual backend ensemble, see the [historical comparison](https://github.com/barbarakotlan/MarketMind/tree/main/docs/benchmarks) on a separate five-stock dataset.

## Optional connected research

Provide `MARKETMIND_BASE_URL` (your trusted MarketMind server origin or its
`/api/public/v2` base) and `MARKETMIND_API_KEY` via the calling process's
environment. Use HTTPS outside loopback. Keep the key out of prompts and
command arguments. Then run

```sh
node dist/marketmind.cjs forecast NVDA --api
node dist/marketmind.cjs setup --api
```

The second command prints a config that starts `mcp --api`. Supply both
environment variables to the MCP process using your host's secret settings.
The config contains no key. Only quote, ensemble and evaluation GET requests
are made. Comparisons request one forecast per symbol. API data may be
cached. Quote retrieval time is not a market timestamp. Lessons remain
simulated. API failures never fall back to sample results. There is no
trading, private portfolio access or background automation.
