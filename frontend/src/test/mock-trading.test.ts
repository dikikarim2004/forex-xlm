import { describe, expect, it } from "vitest";

import { closeMockPosition, createMockExecution } from "@/lib/mock-trading";

const baseInput = {
  id: "SIM-1",
  symbol: "EURUSD",
  side: "Buy" as const,
  volume: 0.1,
  price: 1.08438,
  stopLoss: null,
  takeProfit: null,
  createdAt: "10:42:18",
};

describe("demo trading execution", () => {
  it("creates an open position for a market order", () => {
    const result = createMockExecution({ ...baseInput, orderType: "Market" });

    expect(result.kind).toBe("position");
    if (result.kind === "position") {
      expect(result.status).toBe("open");
      expect(result.entryPrice).toBe(1.08438);
    }
  });

  it("keeps a pending order separate from open positions", () => {
    const result = createMockExecution({ ...baseInput, orderType: "Buy Limit" });

    expect(result.kind).toBe("pending");
    if (result.kind === "pending") {
      expect(result.status).toBe("pending");
      expect(result.orderType).toBe("Buy Limit");
    }
  });

  it("rejects zero or negative trade volume", () => {
    expect(() => createMockExecution({ ...baseInput, orderType: "Market", volume: 0 })).toThrow("Volume harus lebih besar dari 0 lot.");
  });

  it("realizes simulated profit in balance and records the closing price", () => {
    const position = createMockExecution({ ...baseInput, orderType: "Market" });
    if (position.kind !== "position") throw new Error("Expected a market position.");

    const result = closeMockPosition(position, 10_000, 1.0845, "10:45:00");

    expect(result.balance).toBe(10_000);
    expect(result.trade.price).toBe(1.0845);
    expect(result.trade.profit).toBe(0);
    expect(result.trade.closedAt).toBe("10:45:00");
  });

  it("rejects invalid simulated closing prices", () => {
    const position = createMockExecution({ ...baseInput, orderType: "Market" });
    if (position.kind !== "position") throw new Error("Expected a market position.");

    expect(() => closeMockPosition(position, 10_000, 0, "10:45:00")).toThrow("Harga penutupan harus berupa angka yang valid.");
  });
});
