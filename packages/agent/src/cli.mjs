import { parseArgs } from "node:util";
import { realpathSync } from "node:fs";
import { createResearch, tools } from "./tools.mjs";
import { serve } from "./mcp.mjs";
import { symbols, topics } from "./demo.mjs";
import { version } from "../package.json";

const help = [
  "MarketMind  ·  Learn and research",
  "Offline simulated demo by default  ·  " + symbols.join("  "),
  "",
  "  marketmind learn ensemble NVDA    Worked lesson and quiz",
  "  marketmind quote AAPL             Price and daily move",
  "  marketmind forecast NVDA          Inspect the ensemble and dates",
  "  marketmind compare NVDA AMD       Compare 2–5 forecasts",
  "  marketmind evaluate TSLA          Study historical errors",
  "  marketmind setup                  Print local MCP configuration",
  "  marketmind mcp                    Serve MCP over stdin/stdout",
  "",
  "Lesson topics  " +
    topics.join(", ") +
    " (ticker optional, defaults to NVDA)",
  "--json   Structured output for lessons and research",
  "--api    Research using MARKETMIND_BASE_URL and MARKETMIND_API_KEY",
  "         Lessons always use demo data. Add --api to mcp for API research.",
].join("\n");

const pct = (n) => (n == null ? "unavailable" : n.toFixed(2) + "%");
function display({ source, snapshot, retrievedAt, operation, data: d, note }) {
  const title =
    source === "simulated"
      ? "SIMULATED DEMO · " + snapshot
      : source + " · retrieved " + retrievedAt;
  const lines = [
    "MarketMind · " + title,
    "",
    [d.symbol, operation.toUpperCase(), d.topic].filter(Boolean).join("  "),
  ];
  switch (operation) {
    case "learn":
      lines.push(
        d.concept,
        "",
        d.example,
        "",
        "Try it  " + d.question,
        "Check   " + d.answer,
      );
      break;
    case "quote":
      lines.push(
        d.company +
          "  " +
          d.price.toFixed(2) +
          " " +
          (d.currency ?? "currency unavailable") +
          "  ·  " +
          pct(d.changePct),
      );
      break;
    case "forecast":
      lines.push(
        d.asOf +
          "  close " +
          d.close +
          "  →  " +
          d.targetDate +
          "  " +
          d.target +
          "  (" +
          pct(d.projectedChangePct) +
          ")",
        d.method + "  ·  " + d.models.join(", "),
        "",
        ...d.predictions.map(
          (p) => p.date + "  " + p.predictedClose.toFixed(2),
        ),
      );
      if (d.components)
        lines.push(
          "",
          "Final estimates",
          ...d.components.map(
            (c) =>
              c.model.padEnd(21) +
              pct(c.weight * 100).padStart(8) +
              "  " +
              c.target.toFixed(2),
          ),
        );
      break;
    case "compare":
      lines.push(
        d.asOf + " → " + d.targetDate,
        "Ticker         Close     Forecast      Move",
        ...d.rows.map(
          (r) =>
            r.symbol.padEnd(10) +
            r.close.toFixed(2).padStart(10) +
            r.target.toFixed(2).padStart(13) +
            pct(r.projectedChangePct).padStart(10),
        ),
      );
      break;
    case "evaluate":
      lines.push(
        (d.start ?? "?") +
          " → " +
          (d.end ?? "?") +
          "  ·  " +
          (d.days ?? "?") +
          " sessions",
        ...d.scores.map(
          (r) =>
            r.model.padEnd(24) +
            " MAE " +
            (r.mae ?? "unavailable") +
            "  ·  direction " +
            pct(r.directionalAccuracyPct),
        ),
      );
      break;
  }
  return [...lines, "", note].join("\n");
}

async function main() {
  const {
    values,
    positionals: [cmd, ...args],
  } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      api: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean" },
    },
  });
  if (values.version) return console.log(version);
  if (values.help || !cmd) return console.log(help);
  if (cmd === "setup" || cmd === "mcp") {
    if (args.length || values.json)
      throw new Error("Use " + cmd + " with optional --api only.");
    if (cmd === "setup") {
      const config = {
        command: process.execPath,
        args: [realpathSync(process.argv[1]), "mcp"],
      };
      if (values.api) config.args.push("--api");
      return console.log(
        JSON.stringify({ mcpServers: { marketmind: config } }, null, 2),
      );
    }
    return serve(createResearch(values.api), values.api);
  }
  if (!Object.hasOwn(tools, cmd))
    throw new Error("Unknown command. Run marketmind --help.");
  if (cmd === "learn" && values.api)
    throw new Error("Lessons use simulated data. Omit --api.");
  if (cmd === "learn" && (!topics.includes(args[0]) || args.length > 2))
    throw new Error(
      "Use marketmind learn <" + topics.join("|") + "> [ticker].",
    );
  if (cmd !== "compare" && cmd !== "learn" && args.length !== 1)
    throw new Error("Supply exactly one ticker, such as NVDA.");
  const input =
    cmd === "compare"
      ? { symbols: args }
      : cmd === "learn"
        ? { topic: args[0], symbol: args[1] }
        : { symbol: args[0] };
  const result = await createResearch(values.api)(cmd, input);
  console.log(values.json ? JSON.stringify(result) : display(result));
}
main().catch((error) => {
  console.error(
    process.argv.includes("--json")
      ? JSON.stringify({ error: error.message })
      : "MarketMind: " + error.message,
  );
  process.exitCode = 1;
});
