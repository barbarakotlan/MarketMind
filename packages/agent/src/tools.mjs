import { z } from "zod";
import * as demo from "./demo.mjs";
import { apiSource } from "./api.mjs";

const ticker = z
  .string()
  .trim()
  .regex(/^[a-zA-Z][a-zA-Z0-9.-]{0,9}$/, "Use a US equity ticker such as NVDA.")
  .toUpperCase();
const single = z.strictObject({ symbol: ticker });
export const tools = {
  quote: {
    schema: single,
    description: "Get a US equity price and daily percentage change.",
  },
  forecast: {
    schema: single,
    description:
      "Inspect a dated ensemble forecast, its reference close and model names.",
  },
  evaluate: {
    schema: single,
    description:
      "Inspect past errors and directional accuracy. Demo scores cover two simple baselines only.",
  },
  compare: {
    schema: z.strictObject({ symbols: z.array(ticker).min(2).max(5) }),
    description:
      "Compare projected percent moves for 2–5 different US stocks over matching dates.",
  },
  learn: {
    schema: z.strictObject({
      topic: z.enum(demo.topics),
      symbol: ticker.optional(),
    }),
    description:
      "Teach returns, ensemble weighting or backtesting with a worked example and quiz. Always simulated. Defaults to NVDA.",
  },
};

export function createResearch(api) {
  const source = api ? apiSource(process.env) : null;
  function sample(symbol) {
    const stock = demo.sample(symbol);
    if (!stock)
      throw new Error(
        "Demo tickers include only " + demo.symbols.join(", ") + ".",
      );
    return stock;
  }
  const read = (operation, symbol) =>
    source ? source[operation](symbol) : demo[operation](sample(symbol));
  async function project(symbol) {
    const forecast = await read("forecast", symbol);
    const final = forecast.predictions.at(-1);
    return {
      ...forecast,
      target: final.predictedClose,
      targetDate: final.date,
      projectedChangePct: demo.round(
        (final.predictedClose / forecast.close - 1) * 100,
      ),
    };
  }
  return async function run(name, raw) {
    if (!Object.hasOwn(tools, name))
      throw new Error("Unknown MarketMind tool.");
    const parsed = tools[name].schema.safeParse(raw);
    if (!parsed.success) throw new Error(parsed.error.issues[0].message);
    const { symbol, symbols, topic } = parsed.data;
    const simulated = !source || name === "learn";
    let data, note;
    switch (name) {
      case "learn":
        data = demo.lesson(topic, sample(symbol ?? "NVDA"));
        note = "A worked exercise with simulated prices.";
        break;
      case "quote":
        data = await read(name, symbol);
        note = simulated
          ? "Daily price change from the previous close."
          : "The quote provider supplies no market timestamp. Retrieval time may differ from trade time.";
        break;
      case "evaluate":
        data = await read(name, symbol);
        note =
          (simulated
            ? "These classroom baselines do not score the seven-session ensemble. "
            : "Fast evaluation requested for 60 days. ") +
          "Lower MAE means smaller average absolute price errors. Directional accuracy counts correct directions. Past scores do not guarantee future results.";
        break;
      case "forecast":
        data = await project(symbol);
        note =
          "The projected move starts at the reference close. Model agreement does not guarantee the outcome.";
        break;
      case "compare": {
        if (new Set(symbols).size !== symbols.length)
          throw new Error("Choose distinct tickers.");
        const forecasts = await Promise.all(symbols.map(project));
        const { asOf, targetDate } = forecasts[0];
        if (
          forecasts.some((f) => f.asOf !== asOf || f.targetDate !== targetDate)
        )
          throw new Error(
            "Forecast windows differ. Inspect each forecast separately.",
          );
        data = {
          asOf,
          targetDate,
          rows: forecasts.map(
            ({ symbol, close, target, projectedChangePct }) => ({
              symbol,
              close,
              target,
              projectedChangePct,
            }),
          ),
        };
        note =
          "Compare percentage moves over the same dates. These are estimates, not realized returns.";
        break;
      }
    }
    return {
      source: simulated ? "simulated" : "MarketMind API v2",
      ...(simulated
        ? { snapshot: demo.asOf }
        : { retrievedAt: new Date().toISOString() }),
      operation: name,
      data,
      note,
    };
  };
}
