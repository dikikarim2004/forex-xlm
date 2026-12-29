export const REFLECTOR_FX_ASSETS = Object.freeze({
  EURUSD: { asset: "EUR", inverse: false },
  GBPUSD: { asset: "GBP", inverse: false },
  USDCHF: { asset: "CHF", inverse: true },
  USDCAD: { asset: "CAD", inverse: true },
});

const isOtherAsset = (asset, code) =>
  asset?.tag === "Other" && asset.values?.[0] === code;

export function validateReflectorMetadata(metadata, maxAgeSeconds) {
  if (!isOtherAsset(metadata.base, "USD")) {
    throw new Error("Reflector base asset must be USD");
  }
  if (!Array.isArray(metadata.assets) ||
      !Object.values(REFLECTOR_FX_ASSETS).map(({ asset }) => asset).every((code) =>
        metadata.assets.some((asset) => isOtherAsset(asset, code)))) {
    throw new Error("Reflector feed must include EUR, GBP, CHF, and CAD");
  }
  if (!Number.isSafeInteger(metadata.decimals) ||
      metadata.decimals < 0 || metadata.decimals > 18) {
    throw new Error("Reflector decimals must be an integer from 0 to 18");
  }
  if (!Number.isSafeInteger(metadata.resolution) ||
      metadata.resolution < 1 || metadata.resolution > maxAgeSeconds) {
    throw new Error("Reflector resolution must be positive and within the configured maximum age");
  }
  return { decimals: metadata.decimals, resolution: metadata.resolution };
}

export function validateReflectorPrice(quote, price, {
  decimals,
  maxAgeSeconds,
  maxDeviationBps,
  inverse = false,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (!Number.isFinite(quote?.bid) || !Number.isFinite(quote?.ask) ||
      quote.bid <= 0 || quote.ask < quote.bid) {
    return { accepted: false, reason: "invalid MT5 quote" };
  }
  if (typeof price?.price !== "bigint" || typeof price?.timestamp !== "bigint" ||
      price.price <= 0n || price.timestamp <= 0n) {
    return { accepted: false, reason: "missing or invalid Reflector price" };
  }

  const timestamp = Number(price.timestamp);
  if (!Number.isSafeInteger(timestamp)) {
    return { accepted: false, reason: "invalid Reflector timestamp" };
  }
  const ageSeconds = nowSeconds - timestamp;
  if (ageSeconds < 0) {
    return { accepted: false, reason: "Reflector price is in the future" };
  }
  if (ageSeconds > maxAgeSeconds) {
    return { accepted: false, reason: "Reflector price is stale" };
  }

  const midpoint = ((quote.bid + quote.ask) / 2) * 100_000_000;
  if (!Number.isSafeInteger(Math.round(midpoint))) {
    return { accepted: false, reason: "invalid MT5 quote precision" };
  }
  const scale = 10n ** BigInt(decimals);
  const midpointScaled = BigInt(Math.round(midpoint));
  const reflectorScaled = price.price * 100_000_000n;
  const difference = inverse
    ? midpointScaled * price.price - scale * 100_000_000n
    : midpointScaled * scale - reflectorScaled;
  const absoluteDifference = difference < 0n ? -difference : difference;
  const comparisonScale = inverse ? scale * 100_000_000n : reflectorScaled;
  if (absoluteDifference * 10_000n > comparisonScale * BigInt(maxDeviationBps)) {
    return { accepted: false, reason: "MT5/Reflector deviation exceeds limit" };
  }
  return { accepted: true };
}
