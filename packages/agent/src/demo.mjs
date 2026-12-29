// Fixed simulated snapshot from the MarketMind Pages demo, including its
// individual model targets at the last of seven forecast sessions.
import data from "./demo.json" with { type: "json" };

export const symbols = data.stocks.map((stock) => stock.symbol);
export const asOf = data.dates.at(-1);
export const round = (n) => Math.round(n * 100) / 100;
const mean = (xs) => xs.reduce((sum, x) => sum + x, 0) / xs.length;

export function sample(symbol) {
  return data.stocks.find((stock) => stock.symbol === symbol);
}

export function quote(stock) {
  return {
    symbol: stock.symbol,
    company: stock.name,
    price: stock.prices.at(-1),
    changePct: stock.change,
    currency: "USD",
    asOf,
  };
}

export function forecast(stock) {
  return {
    symbol: stock.symbol,
    asOf,
    close: stock.prices.at(-1),
    method: "Weighted average",
    models: data.models,
    components: data.models.map((model, i) => ({
      model,
      weight: data.weights[i],
      target: stock.targets[i],
    })),
    predictions: data.future.map((date, i) => ({
      date,
      predictedClose: stock.forecast[i],
    })),
  };
}

// Evaluate two transparent one-session baselines, never the synthetic forecast.
// Each prediction uses only closes strictly before the session being scored.
export function evaluate(stock) {
  const rows = stock.prices.slice(6).map((actual, j) => {
    const i = j + 6;
    const prior = stock.prices.slice(i - 6, i);
    return {
      date: data.dates[i],
      actual,
      previous: prior.at(-1),
      average: round(mean(prior.slice(1))),
      momentum: round(prior.at(-1) + (prior.at(-1) - prior[0]) / 5),
    };
  });
  const score = (model, key) => ({
    model,
    mae: round(mean(rows.map((r) => Math.abs(r[key] - r.actual)))),
    directionalAccuracyPct: round(
      100 *
        mean(
          rows.map((r) =>
            Number(
              Math.sign(r[key] - r.previous) ===
                Math.sign(r.actual - r.previous),
            ),
          ),
        ),
    ),
  });
  return {
    symbol: stock.symbol,
    start: rows[0].date,
    end: asOf,
    days: rows.length,
    scores: [
      score("Five-close average", "average"),
      score("Five-session momentum", "momentum"),
    ],
    lastExample: rows.at(-1),
  };
}

export const topics = ["returns", "ensemble", "backtest"];

export function lesson(topic, stock) {
  const { symbol, price } = quote(stock);
  if (topic === "returns") {
    const prior = stock.prices.at(-2);
    return {
      topic,
      symbol,
      concept:
        "A percentage return measures the change relative to the starting price. This example excludes dividends and fees.",
      example:
        "From $" +
        prior +
        " to $" +
        price +
        ", the return is (" +
        price +
        " / " +
        prior +
        " - 1) × 100 = " +
        round((price / prior - 1) * 100) +
        "%.",
      question:
        "If the price moved back to the previous close, would the percentage move have the same magnitude?",
      answer:
        "No. The starting price changes. The reverse move is " +
        round((prior / price - 1) * 100) +
        "%.",
    };
  }
  if (topic === "ensemble") {
    const { components, predictions } = forecast(stock);
    const largest = components.reduce((a, b) => (a.weight > b.weight ? a : b));
    return {
      topic,
      symbol,
      components,
      concept:
        "An ensemble combines several estimates. Here each end price is multiplied by its weight, then the contributions are added.",
      example:
        components.map((c) => c.weight + " × " + c.target).join(" + ") +
        " ≈ $" +
        predictions.at(-1).predictedClose +
        " on " +
        predictions.at(-1).date +
        ".",
      question:
        "If only the " +
        largest.model +
        " estimate rises by $10, how much does the ensemble rise?",
      answer:
        largest.weight +
        " × $10 = $" +
        round(largest.weight * 10) +
        ". A larger weight gives more influence, even if that model is wrong.",
    };
  }
  const { lastExample: r, scores, days } = evaluate(stock);
  return {
    topic,
    symbol,
    scores,
    concept:
      "A rolling backtest predicts each close from earlier data. Mean absolute error (MAE) averages the dollar size of the misses.",
    example:
      "On " +
      r.date +
      " the five-close average predicted $" +
      r.average +
      " and the close was $" +
      r.actual +
      ". That miss contributes $" +
      round(Math.abs(r.actual - r.average)) +
      " to the sum of errors over " +
      days +
      " sessions.",
    question:
      "Would including that day's close in its own forecast make this a fair test?",
    answer:
      "No. That leaks the outcome into the prediction. Even a fair test on this small sample may not generalize.",
  };
}
