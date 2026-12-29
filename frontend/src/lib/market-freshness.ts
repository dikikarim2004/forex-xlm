type QuoteTimestamp = { at?: number };

export function isFreshMt5Quote(
  source: string,
  quote: QuoteTimestamp | undefined,
  now = Date.now(),
) {
  if (source !== "mt5" || typeof quote?.at !== "number") return false;
  const age = now - quote.at;
  return Number.isFinite(age) && age >= 0 && age <= 30_000;
}
