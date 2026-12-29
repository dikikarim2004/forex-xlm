export const STROOPS_PER_XLM = 10_000_000n;
export const MIN_LP_DEPOSIT = STROOPS_PER_XLM;

export function estimateMarginStroops(
  lots: bigint,
  contractSize: bigint,
  priceE8: bigint,
  leverage: bigint,
): bigint {
  if (lots <= 0n || contractSize <= 0n || priceE8 <= 0n || leverage <= 0n) {
    throw new RangeError("Margin inputs must be positive.");
  }
  const notional = (lots * contractSize * priceE8) / 1_000n;
  return notional / leverage;
}

export function parseXlmAmount(value: string): bigint | null {
  const normalized = value.trim();
  const match = /^(\d+)(?:\.(\d{0,7}))?$/.exec(normalized);
  if (!match) return null;
  const whole = BigInt(match[1]!);
  const fraction = BigInt((match[2] ?? "").padEnd(7, "0") || "0");
  return whole * STROOPS_PER_XLM + fraction;
}
