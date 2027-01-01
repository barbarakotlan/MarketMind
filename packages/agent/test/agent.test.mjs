import assert from "node:assert/strict";
import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const file = resolve(process.env.MARKETMIND_TEST_EXECUTABLE || "dist/marketmind.cjs");
const execute = promisify(execFile);
const cli = (args, env = {}) =>
  execute(process.execPath, [file, ...args], {
    env: { PATH: process.env.PATH, ...env },
    timeout: 12000,
  });
async function data(args, env) {
  const { stdout, stderr } = await cli([...args, "--json"], env);
  assert.equal(stderr, "");
  return JSON.parse(stdout);
}

test("demo ignores environment credentials and quotes are labeled", async () => {
  const result = await data(["quote", "nvda"], {
    MARKETMIND_BASE_URL: "http://127.0.0.1:1",
    MARKETMIND_API_KEY: "unused",
  });
  assert.equal(result.source, "simulated");
  assert.equal(result.snapshot, "2025-10-31");
  assert.equal(result.data.price, 187.62);
  assert.match((await cli(["quote", "NVDA"])).stdout, /SIMULATED DEMO/);
});

test("all demo tickers reproduce the seven-session weighted estimate", async () => {
  for (const ticker of ["NVDA", "AAPL", "AMD", "META", "TSLA", "NFLX"]) {
    const { data: d } = await data(["forecast", ticker]);
    assert.equal(d.predictions.length, 7);
    assert.equal(d.predictions.at(-1).date, d.targetDate);
    assert.equal(
      d.components.reduce((s, c) => s + c.weight, 0),
      1,
    );
    assert.ok(
      Math.abs(
        d.components.reduce((s, c) => s + c.weight * c.target, 0) - d.target,
      ) <= 0.005001,
    );
  }
});

test("comparison measures the same window and preserves order", async () => {
  const { data: d } = await data(["compare", "nvda", "amd"]);
  assert.deepEqual(
    d.rows.map((r) => [r.symbol, r.projectedChangePct]),
    [
      ["NVDA", 5.77],
      ["AMD", 4.03],
    ],
  );
  assert.equal(d.targetDate, "2025-11-11");
});

test("backtest uses earlier closes and distinguishes price error from direction", async () => {
  const { data: d } = await data(["evaluate", "NVDA"]);
  assert.equal(d.days, 20);
  assert.deepEqual(
    d.scores.map((r) => [r.mae, r.directionalAccuracyPct]),
    [
      [3.22, 65],
      [2.83, 40],
    ],
  );
  assert.equal(d.lastExample.actual, 187.62);
  assert.equal(
    d.lastExample.average,
    Math.round((177.15 + 177.7 + 183.06 + 182.67 + 182.44) * 20) / 100,
  );
  const lesson = await data(["learn", "backtest"]);
  assert.deepEqual(lesson.data.scores, d.scores);
});

test("lessons use the selected stock and include a worked question", async () => {
  const { data: d } = await data(["learn", "returns", "TSLA"]);
  assert.match(d.example, /411.35/);
  assert.match(d.example, /-2.16%/);
  assert.ok(d.question && d.answer);
  const example = await data(["learn", "ensemble"]);
  assert.match(example.data.answer, /\$3/);
});

test("rejects ambiguous input without silently using demo data", async () => {
  for (const args of [
    ["quote", "IBM"],
    ["forecast", "../api"],
    ["compare", "amd", "AMD"],
    ["learn", "other"],
    ["evaluate"],
    ["quote", "AAPL", "--api"],
    ["trade", "AAPL"],
  ]) {
    await assert.rejects(
      data(args),
      (err) =>
        err.code === 1 && !err.stdout && Boolean(JSON.parse(err.stderr).error),
    );
  }
});

async function connect(t, env) {
  const setup = JSON.parse(
    (await cli(["setup", ...(env ? ["--api"] : [])])).stdout,
  );
  const transport = new StdioClientTransport({
    ...setup.mcpServers.marketmind,
    env,
  });
  const client = new Client({ name: "marketmind-test", version: "1" });
  t.after(() => client.close());
  await client.connect(transport);
  return client;
}

test("generated MCP config starts a real stdio session with CLI parity", async (t) => {
  const client = await connect(t);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 5);
  assert.ok(
    tools.every(
      (tool) =>
        tool.annotations.readOnlyHint && !tool.annotations.openWorldHint,
    ),
  );
  for (const [name, args, params] of [
    ["quote", ["NVDA"], { symbol: "nvda" }],
    ["forecast", ["TSLA"], { symbol: "TSLA" }],
    ["compare", ["AMD", "AAPL"], { symbols: ["AMD", "AAPL"] }],
    ["evaluate", ["META"], { symbol: "META" }],
    ["learn", ["ensemble"], { topic: "ensemble" }],
  ]) {
    const result = await client.callTool({
      name: "marketmind_" + name,
      arguments: params,
    });
    assert.ok(!result.isError, result.content[0].text);
    assert.deepEqual(result.structuredContent, await data([name, ...args]));
    assert.deepEqual(
      JSON.parse(result.content[0].text),
      result.structuredContent,
    );
  }
  for (const params of [
    { symbol: "IBM" },
    { symbol: "NVDA", api: true },
    { symbol: "../../x" },
  ]) {
    const result = await client.callTool({
      name: "marketmind_quote",
      arguments: params,
    });
    assert.ok(result.isError);
  }
});

test("API mode uses the v2 GET contract, validates responses and suppresses errors containing secrets", async (t) => {
  const calls = [];
  const server = createServer((req, res) => {
    calls.push([req.method, req.url, req.headers.authorization]);
    const symbol = req.url.split("?")[0].split("/").at(-1);
    res.setHeader("content-type", "application/json");
    if (symbol === "FAIL") {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: { message: "private-value" } }));
    }
    if (symbol === "BAD")
      return res.end(
        JSON.stringify({
          symbol: "WRONG",
          price: 1,
          change_percent: 0,
          company_name: "other",
        }),
      );
    if (req.url.includes("/stock/"))
      return res.end(
        JSON.stringify({
          symbol,
          price: 111,
          change_percent: 1,
          company_name: "Example",
        }),
      );
    if (req.url.includes("/evaluations/"))
      return res.end(
        JSON.stringify({
          symbol,
          testPeriod: { days: 60 },
          models: {
            Example: { metrics: { mae: 1.2, directional_accuracy: 52 } },
          },
        }),
      );
    res.end(
      JSON.stringify({
        symbol,
        recent_date: "2025-03-03",
        recent_close: 100,
        predictions: [
          {
            date: symbol === "AMD" ? "2025-03-05" : "2025-03-04",
            predictedClose: 110,
          },
        ],
        models_used: ["Example"],
        ensemble_method: "weighted_average",
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const env = {
    MARKETMIND_BASE_URL: "http://127.0.0.1:" + server.address().port,
    MARKETMIND_API_KEY: "private-value",
  };
  const client = await connect(t, env);
  const result = await client.callTool({
    name: "marketmind_quote",
    arguments: { symbol: "NVDA" },
  });
  assert.equal(result.structuredContent.data.price, 111);
  assert.equal(result.structuredContent.source, "MarketMind API v2");
  const lesson = await client.callTool({
    name: "marketmind_learn",
    arguments: { topic: "ensemble" },
  });
  assert.equal(lesson.structuredContent.source, "simulated");
  assert.equal(
    (await data(["forecast", "AAA", "--api"], env)).data.projectedChangePct,
    10,
  );
  assert.equal(
    (await data(["evaluate", "AAA", "--api"], env)).data.scores[0]
      .directionalAccuracyPct,
    52,
  );
  assert.deepEqual(
    calls.map((c) => c[1]),
    [
      "/api/public/v2/stock/NVDA",
      "/api/public/v2/predictions/ensemble/AAA",
      "/api/public/v2/evaluations/AAA?test_days=60&fast_mode=true",
    ],
  );
  assert.ok(
    calls.every(
      ([method, , auth]) => method === "GET" && auth === "Bearer private-value",
    ),
  );
  await assert.rejects(
    data(["compare", "AAA", "AMD", "--api"], env),
    /windows differ/,
  );
  for (const symbol of ["FAIL", "BAD"]) {
    await assert.rejects(
      data(["quote", symbol, "--api"], env),
      (e) =>
        !e.stdout &&
        !e.stderr.includes("private-value") &&
        e.stderr.includes("request failed"),
    );
  }
  await assert.rejects(
    data(["quote", "AAA", "--api"], {
      ...env,
      MARKETMIND_BASE_URL: "http://example.org",
    }),
    /HTTPS/,
  );
});
