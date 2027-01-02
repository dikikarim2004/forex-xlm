type QuoteTimestamp = { at?: number };

export function isUsableMt5Quote(
  source: string,
  quote: QuoteTimestamp | undefined,
  now = Date.now(),
) {
  if (source !== "mt5" || typeof quote?.at !== "number") return false;
  const age = now - quote.at;
  return Number.isFinite(age) && age >= 0;
}

export function isFreshMt5Quote(
  source: string,
  quote: QuoteTimestamp | undefined,
  now = Date.now(),
) {
  if (!isUsableMt5Quote(source, quote, now) || typeof quote?.at !== "number") return false;
  return now - quote.at <= 30_000;
}
