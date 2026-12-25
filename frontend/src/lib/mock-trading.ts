export type TradeSide = "Buy" | "Sell";
export type PendingOrderType = "Buy Limit" | "Sell Limit" | "Buy Stop" | "Sell Stop" | "Buy Stop Limit" | "Sell Stop Limit";
export type MockOrderType = "Market" | PendingOrderType;

export type MockExecutionInput = {
  id: string;
  symbol: string;
  side: TradeSide;
  orderType: MockOrderType;
  volume: number;
  price: number;
  stopLoss: number | null;
  takeProfit: number | null;
  createdAt: string;
};

type MockExecutionBase = {
  id: string;
  symbol: string;
  side: TradeSide;
  volume: number;
  price: number;
  stopLoss: number | null;
  takeProfit: number | null;
  createdAt: string;
};

export type MockPosition = MockExecutionBase & {
  kind: "position";
  orderType: "Market";
  entryPrice: number;
  status: "open";
  profit: number;
};

export type MockPendingOrder = MockExecutionBase & {
  kind: "pending";
  orderType: PendingOrderType;
  status: "pending";
};

export type MockExecution = MockPosition | MockPendingOrder;

export type MockClosedTrade = {
  id: string;
  symbol: string;
  side: TradeSide;
  volume: number;
  price: number;
  commission: number;
  profit: number;
  closedAt: string;
};

export function createMockExecution(input: MockExecutionInput): MockExecution {
  if (!Number.isFinite(input.volume) || input.volume <= 0) {
    throw new Error("Volume harus lebih besar dari 0 lot.");
  }
  if (!Number.isFinite(input.price) || input.price <= 0) {
    throw new Error("Harga order harus berupa angka yang valid.");
  }

  const base = {
    id: input.id,
    symbol: input.symbol,
    side: input.side,
    volume: input.volume,
    price: input.price,
    stopLoss: input.stopLoss,
    takeProfit: input.takeProfit,
    createdAt: input.createdAt,
  };

  if (input.orderType === "Market") {
    return {
      ...base,
      kind: "position",
      orderType: "Market",
      entryPrice: input.price,
      status: "open",
      profit: 0,
    };
  }

  return {
    ...base,
    kind: "pending",
    orderType: input.orderType,
    status: "pending",
  };
}

export function closeMockPosition(
  position: MockPosition,
  balance: number,
  closePrice: number,
  closedAt: string,
) {
  if (!Number.isFinite(closePrice) || closePrice <= 0) {
    throw new Error("Harga penutupan harus berupa angka yang valid.");
  }

  return {
    balance: balance + position.profit,
    trade: {
      id: position.id,
      symbol: position.symbol,
      side: position.side,
      volume: position.volume,
      price: closePrice,
      commission: 0,
      profit: position.profit,
      closedAt,
    } satisfies MockClosedTrade,
  };
}
