import assert from "node:assert/strict";
import test from "node:test";
import {
  validateReflectorMetadata,
  validateReflectorPrice,
} from "./reflector-price.mjs";

const settings = {
  decimals: 14,
  maxAgeSeconds: 600,
  maxDeviationBps: 100,
  nowSeconds: 1_798_464_120,
};

const metadata = {
  base: { tag: "Other", values: ["USD"] },
  assets: [
    { tag: "Other", values: ["EUR"] },
    { tag: "Other", values: ["GBP"] },
    { tag: "Other", values: ["CHF"] },
    { tag: "Other", values: ["CAD"] },
  ],
  decimals: 14,
  resolution: 300,
};

test("accepts verified USD-based EUR/GBP metadata", () => {
  assert.deepEqual(validateReflectorMetadata(metadata, 600), {
    decimals: 14,
    resolution: 300,
  });
});

test("rejects metadata with a missing pair or unexpected base", () => {
  assert.throws(() => validateReflectorMetadata({
    ...metadata,
    assets: [metadata.assets[0]],
  }, 600), /include EUR, GBP, CHF, and CAD/);
  assert.throws(() => validateReflectorMetadata({
    ...metadata,
    base: { tag: "Other", values: ["XLM"] },
  }, 600), /base asset must be USD/);
});

test("accepts an in-band price with a recent oracle timestamp", () => {
  assert.deepEqual(validateReflectorPrice(
    { bid: 1.06803, ask: 1.06806 },
    { price: 106_805_000_000_000n, timestamp: 1_798_464_000n },
    settings,
  ), { accepted: true });
});

test("validates inverse Reflector CHF and CAD prices against USDCHF and USDCAD", () => {
  assert.deepEqual(validateReflectorPrice(
    { bid: 0.8953, ask: 0.8955 },
    { price: 111_682_000_000_000n, timestamp: 1_798_464_000n },
    { ...settings, inverse: true },
  ), { accepted: true });
  assert.deepEqual(validateReflectorPrice(
    { bid: 1.3740, ask: 1.3742 },
    { price: 72_775_000_000_000n, timestamp: 1_798_464_000n },
    { ...settings, inverse: true },
  ), { accepted: true });
  assert.equal(validateReflectorPrice(
    { bid: 0.80, ask: 0.81 },
    { price: 111_682_000_000_000n, timestamp: 1_798_464_000n },
    { ...settings, inverse: true },
  ).reason, "MT5/Reflector deviation exceeds limit");
});

test("accepts deviation exactly at the configured limit", () => {
  assert.deepEqual(validateReflectorPrice(
    { bid: 1.0099, ask: 1.0101 },
    { price: 100_000_000_000_000n, timestamp: 1_798_464_000n },
    settings,
  ), { accepted: true });
});

test("accepts an oracle price exactly at the configured age limit", () => {
  assert.deepEqual(validateReflectorPrice(
    { bid: 1.06803, ask: 1.06806 },
    { price: 106_805_000_000_000n, timestamp: 1_798_463_520n },
    settings,
  ), { accepted: true });
});

test("rejects missing, stale, future, and out-of-tolerance prices", () => {
  const quote = { bid: 1.06803, ask: 1.06806 };
  assert.equal(validateReflectorPrice(quote, undefined, settings).accepted, false);
  assert.equal(validateReflectorPrice(quote, {
    price: 106_805_000_000_000n,
    timestamp: 1_798_463_519n,
  }, settings).reason, "Reflector price is stale");
  assert.equal(validateReflectorPrice(quote, {
    price: 106_805_000_000_000n,
    timestamp: 1_798_464_121n,
  }, settings).reason, "Reflector price is in the future");
  assert.equal(validateReflectorPrice(quote, {
    price: 100_000_000_000_000n,
    timestamp: 1_798_464_000n,
  }, settings).reason, "MT5/Reflector deviation exceeds limit");
});
