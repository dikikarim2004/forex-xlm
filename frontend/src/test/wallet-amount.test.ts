import { describe, expect, it } from "vitest";
import { estimateMarginStroops } from "@/lib/wallet-amount";

describe("estimateMarginStroops", () => {
  it("uses the contract's lot, quote precision, and leverage formula", () => {
    expect(estimateMarginStroops(10n, 100_000n, 106_694_000n, 10n)).toBe(10_669_400_000n);
  });

  it("rejects non-positive inputs", () => {
    expect(() => estimateMarginStroops(0n, 100_000n, 106_694_000n, 10n)).toThrow(RangeError);
  });
});
