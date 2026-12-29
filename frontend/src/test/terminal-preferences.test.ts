import { describe, expect, it } from "vitest";
import {
  defaultTerminalPreferences,
  parseTerminalPreferences,
  serializeTerminalPreferences,
} from "@/lib/terminal-preferences";

describe("terminal preferences", () => {
  it("uses the requested initial order defaults", () => {
    expect(defaultTerminalPreferences.orderVolume).toBe("0.01");
    expect(defaultTerminalPreferences.orderLeverage).toBe(50);
  });

  it("round-trips UI and order settings", () => {
    const preferences = {
      ...defaultTerminalPreferences,
      symbol: "GBPUSD",
      orderVolume: "0.25",
      orderLeverage: 37,
      stopLoss: "1.25000",
      showVolume: true,
    };

    expect(parseTerminalPreferences(serializeTerminalPreferences(preferences))).toEqual(preferences);
  });

  it("replaces invalid persisted values with safe defaults", () => {
    const stored = JSON.stringify({
      version: 1,
      preferences: { symbol: "INVALID", orderVolume: "-1", orderLeverage: 500 },
    });

    expect(parseTerminalPreferences(stored)).toMatchObject({
      symbol: defaultTerminalPreferences.symbol,
      orderVolume: defaultTerminalPreferences.orderVolume,
      orderLeverage: defaultTerminalPreferences.orderLeverage,
    });
  });

  it("rejects malformed or unsupported preference data", () => {
    expect(() => parseTerminalPreferences("{")).toThrow("not valid JSON");
    expect(() => parseTerminalPreferences(JSON.stringify({ version: 2, preferences: {} }))).toThrow(
      "unsupported format",
    );
  });
});
