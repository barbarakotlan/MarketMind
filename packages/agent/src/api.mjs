import { z } from "zod";
import {
  MarketMindClient,
  MarketMindApiError,
} from "../../client/src/index.ts";

const label = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[^\x00-\x1f\x7f]+$/);
const price = z.number().positive();
const quoteSchema = z.object({
  symbol: label,
  company_name: label,
  price,
  change_percent: z.number().nullable(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullish(),
});
const forecastSchema = z.object({
  symbol: label,
  recent_date: z.iso.date(),
  recent_close: price,
  predictions: z
    .array(z.object({ date: z.iso.date(), predictedClose: price }))
    .min(1)
    .max(365),
  models_used: z.array(label),
  ensemble_method: label,
});
const evaluationSchema = z.object({
  symbol: label,
  testPeriod: z.object({
    startDate: label.nullish(),
    endDate: label.nullish(),
    days: z.number().int().positive().nullish(),
  }),
  models: z.record(
    label,
    z.object({
      metrics: z.object({
        mae: z.number().nonnegative().nullish(),
        directional_accuracy: z.number().min(0).max(100).nullish(),
      }),
    }),
  ),
});

export function apiSource(env) {
  const key = env.MARKETMIND_API_KEY?.trim();
  const url = parseUrl(env.MARKETMIND_BASE_URL);
  if (!key || !url)
    throw new Error(
      "API mode requires MARKETMIND_BASE_URL and MARKETMIND_API_KEY. Omit --api for the offline demo.",
    );
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Use an HTTPS base URL without credentials, query or fragment. HTTP is limited to loopback.",
    );
  }
  const client = new MarketMindClient({
    apiKey: key,
    baseUrl: url.href,
    timeoutMs: 60000,
    fetch: (url, init) => fetch(url, { ...init, redirect: "error" }),
  });
  async function request(symbol, schema, call) {
    try {
      const data = schema.parse(await call());
      if (data.symbol.toUpperCase() !== symbol) throw new Error();
      return data;
    } catch (error) {
      // Never relay server bodies, credentials or arbitrary transport errors.
      const status =
        error instanceof MarketMindApiError
          ? " (HTTP " + error.status + ")"
          : "";
      throw new Error(
        "MarketMind API request failed or returned invalid data for " +
          symbol +
          status +
          ". Check access, ticker and service availability.",
      );
    }
  }
  return {
    async quote(symbol) {
      const q = await request(symbol, quoteSchema, () =>
        client.assets.get(symbol),
      );
      return {
        symbol,
        company: q.company_name,
        price: q.price,
        changePct: q.change_percent,
        currency: q.currency ?? null,
        asOf: null,
      };
    },
    async forecast(symbol) {
      const f = await request(symbol, forecastSchema, () =>
        client.predictions.getEnsemble(symbol),
      );
      let previous = f.recent_date;
      for (const point of f.predictions) {
        if (point.date <= previous)
          throw new Error(
            "Forecast dates must follow the reference close in order.",
          );
        previous = point.date;
      }
      return {
        symbol,
        asOf: f.recent_date,
        close: f.recent_close,
        method: f.ensemble_method,
        models: f.models_used,
        predictions: f.predictions,
      };
    },
    async evaluate(symbol) {
      const e = await request(symbol, evaluationSchema, () =>
        client.evaluations.get(symbol, { testDays: 60, fastMode: true }),
      );
      const scores = Object.entries(e.models)
        .map(([model, { metrics }]) => ({
          model,
          mae: metrics.mae ?? null,
          directionalAccuracyPct: metrics.directional_accuracy ?? null,
        }))
        .filter(
          (row) => row.mae !== null || row.directionalAccuracyPct !== null,
        );
      if (!scores.length)
        throw new Error("No evaluation scores available for " + symbol + ".");
      return {
        symbol,
        start: e.testPeriod.startDate ?? null,
        end: e.testPeriod.endDate ?? null,
        days: e.testPeriod.days ?? null,
        scores,
      };
    },
  };
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
