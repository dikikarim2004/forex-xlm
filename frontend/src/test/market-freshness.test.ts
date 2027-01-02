import { describe, expect, it } from "vitest";
import { isFreshMt5Quote, isUsableMt5Quote } from "@/lib/market-freshness";

describe("isFreshMt5Quote", () => {
  it("accepts MT5 quotes up to the 30-second freshness limit", () => {
    expect(isFreshMt5Quote("mt5", { at: 70_000 }, 100_000)).toBe(true);
  });

  it("keeps a valid older MT5 quote usable for display", () => {
    expect(isUsableMt5Quote("mt5", { at: 70_000 }, 100_000)).toBe(true);
    expect(isUsableMt5Quote("mt5", { at: 69_999 }, 100_000)).toBe(true);
  });

  it("rejects stale, future-dated, missing, and replay quotes", () => {
    expect(isFreshMt5Quote("mt5", { at: 69_999 }, 100_000)).toBe(false);
    expect(isFreshMt5Quote("mt5", { at: 100_001 }, 100_000)).toBe(false);
    expect(isFreshMt5Quote("mt5", {}, 100_000)).toBe(false);
    expect(isFreshMt5Quote("replay", { at: 100_000 }, 100_000)).toBe(false);
  });

  it("rejects future-dated, missing, and replay quotes for display", () => {
    expect(isUsableMt5Quote("mt5", { at: 100_001 }, 100_000)).toBe(false);
    expect(isUsableMt5Quote("mt5", {}, 100_000)).toBe(false);
    expect(isUsableMt5Quote("replay", { at: 100_000 }, 100_000)).toBe(false);
  });
});
