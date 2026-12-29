export const TERMINAL_PREFERENCES_KEY = "piporbit.terminal-preferences.v1";
export const WALLET_ADDRESS_KEY = "piporbit.wallet-address";

const symbols = ["EURUSD", "GBPUSD", "USDJPY", "USDCHF", "AUDUSD", "USDCAD", "NZDUSD", "XAUUSD", "XAGUSD"] as const;
const timeframes = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1", "MN"] as const;
const terminalTabs = ["Trade", "Exposure", "History", "News", "Mailbox", "Calendar"] as const;
const orderTypes = [
  "Market",
  "Buy Limit",
  "Sell Limit",
  "Buy Stop",
  "Sell Stop",
  "Buy Stop Limit",
  "Sell Stop Limit",
] as const;

export type TerminalPreferences = {
  symbol: string;
  category: "Forex" | "Metals" | "Indices" | "Crypto";
  timeframe: string;
  chartMode: "Candles" | "Bars" | "Line";
  activeTerminalTab: "Trade" | "Exposure" | "History" | "News" | "Mailbox" | "Calendar";
  mobileSection: "chart" | "watchlist" | "trade" | "positions";
  showMovingAverage: boolean;
  showRsi: boolean;
  showVolume: boolean;
  showGrid: boolean;
  showCrosshair: boolean;
  showTrendLine: boolean;
  autoScroll: boolean;
  chartZoom: number;
  watchlistSymbols: string[];
  orderType: "Market" | "Buy Limit" | "Sell Limit" | "Buy Stop" | "Sell Stop" | "Buy Stop Limit" | "Sell Stop Limit";
  orderSide: "Buy" | "Sell";
  orderVolume: string;
  orderLeverage: number;
  orderPrice: string;
  stopLoss: string;
  takeProfit: string;
  showDepth: boolean;
  darkMode: boolean;
};

export const defaultTerminalPreferences: TerminalPreferences = {
  symbol: "EURUSD",
  category: "Forex",
  timeframe: "H1",
  chartMode: "Candles",
  activeTerminalTab: "Trade",
  mobileSection: "chart",
  showMovingAverage: true,
  showRsi: true,
  showVolume: false,
  showGrid: true,
  showCrosshair: false,
  showTrendLine: false,
  autoScroll: true,
  chartZoom: 1,
  watchlistSymbols: [...symbols],
  orderType: "Market",
  orderSide: "Buy",
  orderVolume: "0.01",
  orderLeverage: 50,
  orderPrice: "1.08438",
  stopLoss: "",
  takeProfit: "",
  showDepth: false,
  darkMode: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function enumValue<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  const match = choices.find((choice) => choice === value);
  return match ?? fallback;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function inputValue(value: unknown, fallback: string): string {
  if (typeof value !== "string" || value === "") return typeof value === "string" ? value : fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? value : fallback;
}

function numberValue(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? value
    : fallback;
}

function isSymbol(value: unknown): value is (typeof symbols)[number] {
  return typeof value === "string" && symbols.some((symbol) => symbol === value);
}

export function parseTerminalPreferences(raw: string | null): TerminalPreferences | null {
  if (raw === null) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Saved terminal preferences are not valid JSON.");
  }
  if (!isRecord(value) || value["version"] !== 1 || !isRecord(value["preferences"])) {
    throw new Error("Saved terminal preferences have an unsupported format.");
  }

  const saved = value["preferences"];
  const fallback = defaultTerminalPreferences;
  const savedSymbols = Array.isArray(saved["watchlistSymbols"])
    ? [...new Set(saved["watchlistSymbols"].filter(isSymbol))]
    : fallback.watchlistSymbols;

  return {
    symbol: enumValue(saved["symbol"], symbols, fallback.symbol),
    category: enumValue(saved["category"], ["Forex", "Metals", "Indices", "Crypto"], fallback.category),
    timeframe: enumValue(saved["timeframe"], timeframes, fallback.timeframe),
    chartMode: enumValue(saved["chartMode"], ["Candles", "Bars", "Line"], fallback.chartMode),
    activeTerminalTab: enumValue(saved["activeTerminalTab"], terminalTabs, fallback.activeTerminalTab),
    mobileSection: enumValue(saved["mobileSection"], ["chart", "watchlist", "trade", "positions"], fallback.mobileSection),
    showMovingAverage: booleanValue(saved["showMovingAverage"], fallback.showMovingAverage),
    showRsi: booleanValue(saved["showRsi"], fallback.showRsi),
    showVolume: booleanValue(saved["showVolume"], fallback.showVolume),
    showGrid: booleanValue(saved["showGrid"], fallback.showGrid),
    showCrosshair: booleanValue(saved["showCrosshair"], fallback.showCrosshair),
    showTrendLine: booleanValue(saved["showTrendLine"], fallback.showTrendLine),
    autoScroll: booleanValue(saved["autoScroll"], fallback.autoScroll),
    chartZoom: numberValue(saved["chartZoom"], 0.75, 1.5, fallback.chartZoom),
    watchlistSymbols: savedSymbols,
    orderType: enumValue(saved["orderType"], orderTypes, fallback.orderType),
    orderSide: enumValue(saved["orderSide"], ["Buy", "Sell"], fallback.orderSide),
    orderVolume: inputValue(saved["orderVolume"], fallback.orderVolume),
    orderLeverage: numberValue(saved["orderLeverage"], 1, 100, fallback.orderLeverage),
    orderPrice: inputValue(saved["orderPrice"], fallback.orderPrice),
    stopLoss: inputValue(saved["stopLoss"], fallback.stopLoss),
    takeProfit: inputValue(saved["takeProfit"], fallback.takeProfit),
    showDepth: booleanValue(saved["showDepth"], fallback.showDepth),
    darkMode: booleanValue(saved["darkMode"], fallback.darkMode),
  };
}

export function serializeTerminalPreferences(preferences: TerminalPreferences): string {
  return JSON.stringify({ version: 1, preferences });
}
