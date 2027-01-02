import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { arg, connectWallet, invoke, restoreWalletAddress, CONTRACT_ID } from "@/lib/stellar";
import { usePipOrbit, type Candle, type CalendarItem, type ChainPosition, type MarketSnapshot } from "@/lib/use-piporbit";
import { isFreshMt5Quote, isUsableMt5Quote } from "@/lib/market-freshness";
import { estimateMarginStroops } from "@/lib/wallet-amount";
import {
  defaultTerminalPreferences,
  parseTerminalPreferences,
  serializeTerminalPreferences,
  TERMINAL_PREFERENCES_KEY,
  WALLET_ADDRESS_KEY,
  type TerminalPreferences,
} from "@/lib/terminal-preferences";
import { WalletDialog } from "@/components/WalletDialog";
import { Slider } from "@/components/ui/slider";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  CandlestickChart,
  ChevronDown,
  ChevronRight,
  Clock3,
  Crosshair,
  Download,
  Ellipsis,
  Expand,
  FileText,
  Globe,
  Grid2X2,
  LineChart,
  List,
  Menu,
  Minus,
  Minimize2,
  MoreHorizontal,
  PanelLeft,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

import { type MockClosedTrade, type MockPendingOrder, type MockPosition, type PendingOrderType, type TradeSide } from "@/lib/mock-trading";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PipOrbit — Forex Trading Terminal" },
      {
        name: "description",
        content: "PipOrbit on-chain forex terminal on Stellar Testnet.",
      },
      { property: "og:title", content: "PipOrbit — Forex Trading Terminal" },
      {
        property: "og:description",
        content: "PipOrbit on-chain forex terminal on Stellar Testnet.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TradingTerminal,
});

type MarketCategory = "Forex" | "Metals" | "Indices" | "Crypto";
type ChartMode = "Candles" | "Bars" | "Line";
type TerminalTab = "Trade" | "Exposure" | "History" | "News" | "Mailbox" | "Calendar";
type MobileSection = "chart" | "watchlist" | "trade" | "positions";

type Instrument = {
  symbol: string;
  label: string;
  category: MarketCategory;
  bid: number;
  ask: number;
  digits: number;
  change: number;
  spread: string;
  quoteFresh: boolean;
  quoteLive: boolean;
};
type PositionView = Omit<MockPosition, "profit"> & { currentPrice: number | null; profit: number | null };

const fallbackInstruments: Instrument[] = [
  { symbol: "EURUSD", label: "Euro / US Dollar", category: "Forex", bid: 0, ask: 0, digits: 5, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "GBPUSD", label: "British Pound / US Dollar", category: "Forex", bid: 0, ask: 0, digits: 5, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "USDJPY", label: "US Dollar / Japanese Yen", category: "Forex", bid: 0, ask: 0, digits: 3, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "USDCHF", label: "US Dollar / Swiss Franc", category: "Forex", bid: 0, ask: 0, digits: 5, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "AUDUSD", label: "Australian Dollar / US Dollar", category: "Forex", bid: 0, ask: 0, digits: 5, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "USDCAD", label: "US Dollar / Canadian Dollar", category: "Forex", bid: 0, ask: 0, digits: 5, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "NZDUSD", label: "New Zealand Dollar / US Dollar", category: "Forex", bid: 0, ask: 0, digits: 5, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "XAUUSD", label: "Gold / US Dollar", category: "Metals", bid: 0, ask: 0, digits: 2, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
  { symbol: "XAGUSD", label: "Silver / US Dollar", category: "Metals", bid: 0, ask: 0, digits: 3, change: 0, spread: "—", quoteFresh: false, quoteLive: false },
];

const timeframes = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1", "MN"];
const categories: MarketCategory[] = ["Forex", "Metals"];
const pendingTypes: PendingOrderType[] = [
  "Buy Limit",
  "Sell Limit",
  "Buy Stop",
  "Sell Stop",
];
const terminalTabs: TerminalTab[] = ["Trade", "Exposure", "History", "News", "Mailbox", "Calendar"];
const menuOptions: Record<string, string[]> = {
  File: ["New Chart", "New Order", "Connect Wallet", "Disconnect"],
  View: ["Market Watch", "Navigator", "Toolbox", "Depth of Market"],
  Insert: ["Indicators", "Objects", "Expert Advisors"],
  Chart: ["Candlesticks", "Bar Chart", "Line Chart", "Auto Scroll"],
  Tools: ["New Order", "Options", "Economic Calendar"],
  Window: ["Tile Windows", "Cascade", "Next Chart"],
  Help: ["User Guide", "About PipOrbit", "Market feed notice"],
};

function formatPrice(value: number, digits = 5) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatMoney(value: number | null) {
  return value === null ? "—" : `${value.toFixed(2)} XLM`;
}

function TradingTerminal() {
  const [symbol, setSymbol] = useState(defaultTerminalPreferences.symbol);
  const [category, setCategory] = useState<MarketCategory>(defaultTerminalPreferences.category);
  const [search, setSearch] = useState("");
  const [timeframe, setTimeframe] = useState(defaultTerminalPreferences.timeframe);
  const [chartMode, setChartMode] = useState<ChartMode>(defaultTerminalPreferences.chartMode);
  const [activeTerminalTab, setActiveTerminalTab] = useState<TerminalTab>(defaultTerminalPreferences.activeTerminalTab);
  const [mobileSection, setMobileSection] = useState<MobileSection>(defaultTerminalPreferences.mobileSection);
  const [showMovingAverage, setShowMovingAverage] = useState(defaultTerminalPreferences.showMovingAverage);
  const [showRsi, setShowRsi] = useState(defaultTerminalPreferences.showRsi);
  const [showVolume, setShowVolume] = useState(defaultTerminalPreferences.showVolume);
  const [showGrid, setShowGrid] = useState(defaultTerminalPreferences.showGrid);
  const [showCrosshair, setShowCrosshair] = useState(defaultTerminalPreferences.showCrosshair);
  const [showTrendLine, setShowTrendLine] = useState(defaultTerminalPreferences.showTrendLine);
  const [autoScroll, setAutoScroll] = useState(defaultTerminalPreferences.autoScroll);
  const [chartZoom, setChartZoom] = useState(defaultTerminalPreferences.chartZoom);
  const [chartFullscreen, setChartFullscreen] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [watchlistDialogOpen, setWatchlistDialogOpen] = useState(false);
  const [aboutDialogOpen, setAboutDialogOpen] = useState(false);
  const [watchlistSymbols, setWatchlistSymbols] = useState<string[]>(defaultTerminalPreferences.watchlistSymbols);
  const [address, setAddress] = useState("");
  const [orderType, setOrderType] = useState<"Market" | PendingOrderType>(defaultTerminalPreferences.orderType);
  const [orderSide, setOrderSide] = useState<TradeSide>(defaultTerminalPreferences.orderSide);
  const [orderVolume, setOrderVolume] = useState(defaultTerminalPreferences.orderVolume);
  const [orderLeverage, setOrderLeverage] = useState(defaultTerminalPreferences.orderLeverage);
  const [orderPrice, setOrderPrice] = useState(defaultTerminalPreferences.orderPrice);
  const [stopLoss, setStopLoss] = useState(defaultTerminalPreferences.stopLoss);
  const [takeProfit, setTakeProfit] = useState(defaultTerminalPreferences.takeProfit);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [showDepth, setShowDepth] = useState(defaultTerminalPreferences.showDepth);
  const [darkMode, setDarkMode] = useState(defaultTerminalPreferences.darkMode);
  const [utcTime, setUtcTime] = useState("—");
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const walletActionStarted = useRef(false);

  useEffect(() => {
    try {
      const saved = parseTerminalPreferences(window.localStorage.getItem(TERMINAL_PREFERENCES_KEY));
      if (saved) {
        setSymbol(saved.symbol);
        setCategory(saved.category);
        setTimeframe(saved.timeframe);
        setChartMode(saved.chartMode);
        setActiveTerminalTab(saved.activeTerminalTab);
        setMobileSection(saved.mobileSection);
        setShowMovingAverage(saved.showMovingAverage);
        setShowRsi(saved.showRsi);
        setShowVolume(saved.showVolume);
        setShowGrid(saved.showGrid);
        setShowCrosshair(saved.showCrosshair);
        setShowTrendLine(saved.showTrendLine);
        setAutoScroll(saved.autoScroll);
        setChartZoom(saved.chartZoom);
        setWatchlistSymbols(saved.watchlistSymbols);
        setOrderType(saved.orderType);
        setOrderSide(saved.orderSide);
        setOrderVolume(saved.orderVolume);
        setOrderLeverage(saved.orderLeverage);
        setOrderPrice(saved.orderPrice);
        setStopLoss(saved.stopLoss);
        setTakeProfit(saved.takeProfit);
        setShowDepth(saved.showDepth);
        setDarkMode(saved.darkMode);
      }
    } catch (error) {
      setNotice(
        `Could not restore saved terminal settings: ${error instanceof Error ? error.message : "unknown storage error"}`,
      );
      setNoticeIsError(true);
    } finally {
      setPreferencesLoaded(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let savedAddress: string | null;
    try {
      savedAddress = window.localStorage.getItem(WALLET_ADDRESS_KEY);
    } catch (error) {
      setNotice(
        `Could not read the saved wallet connection: ${error instanceof Error ? error.message : "unknown storage error"}`,
      );
      setNoticeIsError(true);
      return () => {
        active = false;
      };
    }
    if (!savedAddress) return;

    void restoreWalletAddress(savedAddress)
      .then((restoredAddress) => {
        if (!active || walletActionStarted.current) return;
        if (restoredAddress) {
          setAddress(restoredAddress);
          return;
        }
        window.localStorage.removeItem(WALLET_ADDRESS_KEY);
        setNotice("The saved wallet is no longer authorized. Reconnect your wallet to continue.");
        setNoticeIsError(false);
      })
      .catch((error: unknown) => {
        if (!active || walletActionStarted.current) return;
        setNotice(
          error instanceof Error ? error.message : "Could not restore the saved wallet connection.",
        );
        setNoticeIsError(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;
    const preferences: TerminalPreferences = {
      symbol,
      category,
      timeframe,
      chartMode,
      activeTerminalTab,
      mobileSection,
      showMovingAverage,
      showRsi,
      showVolume,
      showGrid,
      showCrosshair,
      showTrendLine,
      autoScroll,
      chartZoom,
      watchlistSymbols,
      orderType,
      orderSide,
      orderVolume,
      orderLeverage,
      orderPrice,
      stopLoss,
      takeProfit,
      showDepth,
      darkMode,
    };
    try {
      window.localStorage.setItem(
        TERMINAL_PREFERENCES_KEY,
        serializeTerminalPreferences(preferences),
      );
    } catch (error) {
      setNotice(
        `Could not save terminal settings: ${error instanceof Error ? error.message : "unknown storage error"}`,
      );
      setNoticeIsError(true);
    }
  }, [
    preferencesLoaded,
    symbol,
    category,
    timeframe,
    chartMode,
    activeTerminalTab,
    mobileSection,
    showMovingAverage,
    showRsi,
    showVolume,
    showGrid,
    showCrosshair,
    showTrendLine,
    autoScroll,
    chartZoom,
    watchlistSymbols,
    orderType,
    orderSide,
    orderVolume,
    orderLeverage,
    orderPrice,
    stopLoss,
    takeProfit,
    showDepth,
    darkMode,
  ]);

  const { market, marketError, marketSnapshot, marketSnapshotError, maxLeverage, lpLockSeconds, appFeeBps, borrowFeeBpsPerDay, account, accountError, accountLoading, accountReady, refresh } = usePipOrbit(symbol, timeframe, address);
  const [walletBalance, chainPositions, chainHistory] = account;
  const instruments: Instrument[] = fallbackInstruments.map((item) => {
    const q = market.quotes.find((quote) => quote.symbol === item.symbol);
    const quoteFresh = isUsableMt5Quote(market.source, q);
    const quoteLive = isFreshMt5Quote(market.source, q);
    if (!q || !quoteFresh) return { ...item, quoteFresh: false, quoteLive: false };
    return { ...item, bid: q.bid, ask: q.ask, digits: q.digits, change: q.change, spread: ((q.ask - q.bid) * 10 ** (q.digits - 1)).toFixed(1), quoteFresh: true, quoteLive };
  });
  const activeInstrument = instruments.find((item) => item.symbol === symbol) ?? instruments[0]!;
  const supportedSymbol = ["EURUSD", "GBPUSD", "USDCHF", "USDCAD"].includes(symbol);
  const contractReady = Boolean(CONTRACT_ID);
  const requestedLots = Math.round(Number(orderVolume) * 100);
  const marginPrice = orderType === "Market" ? activeInstrument.ask : Number(orderPrice);
  const marginPriceE8 = Math.round(marginPrice * 1e8);
  const estimatedMargin =
    Number.isSafeInteger(requestedLots) &&
    requestedLots > 0 &&
    Number.isSafeInteger(marginPriceE8) &&
    marginPriceE8 > 0
      ? estimateMarginStroops(BigInt(requestedLots), 100_000n, BigInt(marginPriceE8), BigInt(orderLeverage))
      : null;
  const formatXlm = (amount: bigint) =>
    (Number(amount) / 1e7).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const orderFundingReason = (() => {
    if (!accountReady || !activeInstrument.quoteLive || estimatedMargin === null) return "";
    if (estimatedMargin > walletBalance) {
      return `Insufficient trader margin: ${formatXlm(estimatedMargin)} XLM required, ${formatXlm(walletBalance)} XLM available. Trader deposits are separate from LP deposits.`;
    }
    if (!marketSnapshot) return "The contract liquidity snapshot is unavailable.";
    const availablePool = marketSnapshot.pool - marketSnapshot.reserved;
    if (estimatedMargin > availablePool) {
      return `Insufficient free pool liquidity: ${formatXlm(estimatedMargin)} XLM required, ${formatXlm(availablePool)} XLM available after reserved margin.`;
    }
    return "";
  })();
  const canTrade = Boolean(
    address &&
    contractReady &&
    supportedSymbol &&
    maxLeverage !== null &&
    orderLeverage <= maxLeverage &&
    activeInstrument.quoteLive &&
    accountReady &&
    !accountError &&
    !accountLoading &&
    !orderFundingReason,
  );
  const tradeDisabledReason = (() => {
    if (!supportedSymbol) {
      return ["AUDUSD", "NZDUSD", "USDJPY"].includes(symbol)
        ? `${symbol} is available as an MT5 quote only; no Reflector Testnet price is available to verify it for on-chain trading.`
        : "On-chain trading is only available for forex pairs with an active Reflector cross-check.";
    }
    if (!contractReady) return "The contract is not configured.";
    if (maxLeverage === null) return marketSnapshotError ?? "Loading risk configuration from the contract.";
    if (orderLeverage > maxLeverage) return `The contract's current maximum leverage is ${maxLeverage}x.`;
    if (!address) return "Connect a Varial Wallet to submit transactions.";
    if (accountError) return "Contract account data is unavailable; refresh before trading.";
    if (accountLoading) return "Loading account data from the contract.";
    if (!accountReady) return "Contract account data is not ready.";
    if (!activeInstrument.quoteLive) {
      return market.source === "replay"
        ? "Replay feed is active; on-chain transactions are disabled."
        : `The latest MT5 quote is older than 30 seconds; on-chain trading is disabled until a fresh quote is available${marketError ? `: ${marketError}` : "."}`;
    }
    if (orderFundingReason) return orderFundingReason;
    return "";
  })();
  const xlm = (v: bigint) => Number(v) / 1e7;
  const px = (v: bigint) => Number(v) / 1e8;
  const base = (p: ChainPosition) => ({ id: String(p.id), symbol: p.symbol, side: (p.long ? "Buy" : "Sell") as TradeSide, volume: Number(p.lots) / 100, stopLoss: p.sl ? px(p.sl) : null, takeProfit: p.tp ? px(p.tp) : null, createdAt: new Date(Number(p.ts) * 1000).toLocaleTimeString("en-US") });
  const positions: PositionView[] = chainPositions.filter((p) => p.filled).map((p) => {
    const q = instruments.find((item) => item.symbol === p.symbol);
    const currentPrice = q?.quoteFresh ? (p.long ? q.bid : q.ask) : null;
    const raw = currentPrice === null ? null : (xlm(p.notional) * (currentPrice - px(p.entry)) / px(p.entry)) * (p.long ? 1 : -1);
    const profit = raw === null ? null : Math.max(-xlm(p.margin), Math.min(xlm(p.margin), raw));
    return { ...base(p), kind: "position", orderType: "Market", status: "open", price: px(p.entry), entryPrice: px(p.entry), currentPrice, profit };
  });
  const pendingOrders: MockPendingOrder[] = chainPositions.filter((p) => !p.filled).map((p) => ({
    ...base(p), kind: "pending", status: "pending", price: px(p.trigger),
    orderType: `${p.long ? "Buy" : "Sell"} ${p.above === p.long ? "Stop" : "Limit"}` as PendingOrderType,
  }));
  const history: MockClosedTrade[] = chainHistory.map((t) => ({ id: String(t.id), symbol: t.symbol, side: t.long ? "Buy" : "Sell", volume: Number(t.lots) / 100, price: px(t.exit), commission: 0, profit: xlm(t.pnl), closedAt: new Date(Number(t.ts) * 1000).toLocaleTimeString("en-US") }));
  const profitAvailable = positions.every((position) => position.profit !== null);
  const currentProfit = positions.reduce((sum, position) => sum + (position.profit ?? 0), 0);
  const margin = chainPositions.filter((p) => p.filled).reduce((sum, p) => sum + xlm(p.margin), 0);
  const balance = xlm(walletBalance) + chainPositions.reduce((sum, p) => sum + xlm(p.margin), 0);
  const equity = profitAvailable ? balance + currentProfit : null;
  const freeMargin = profitAvailable ? xlm(walletBalance) + currentProfit : null;
  const filteredInstruments = instruments.filter((item) => {
    const matchesCategory = item.category === category;
    const matchesSearch = `${item.symbol} ${item.label}`.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch && watchlistSymbols.includes(item.symbol);
  });

  useEffect(() => {
    if (maxLeverage !== null && orderLeverage > maxLeverage) setOrderLeverage(maxLeverage);
  }, [maxLeverage, orderLeverage]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobileSection("watchlist");
        window.requestAnimationFrame(() => document.getElementById("market-watch-search")?.focus());
      }
      if (event.key === "Escape") setChartFullscreen(false);
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    const updateTime = () =>
      setUtcTime(
        new Date().toLocaleTimeString("en-US", {
          timeZone: "UTC",
          timeZoneName: "short",
        }),
      );
    updateTime();
    const timer = window.setInterval(updateTime, 1000);
    return () => window.clearInterval(timer);
  }, []);

  function selectInstrument(nextSymbol: string) {
    const nextInstrument = instruments.find((item) => item.symbol === nextSymbol);
    if (!nextInstrument) return;
    setSymbol(nextSymbol);
    setOrderPrice(nextInstrument.quoteFresh ? formatPrice(nextInstrument.ask, nextInstrument.digits) : "");
    setActiveMenu(null);
  }

  function showMessage(message: string, isError = false) {
    setNotice(message);
    setNoticeIsError(isError);
    window.setTimeout(() => setNotice(""), 3200);
  }

  function disconnectWallet() {
    walletActionStarted.current = true;
    setAddress("");
    setAccountDialogOpen(false);
    try {
      window.localStorage.removeItem(WALLET_ADDRESS_KEY);
      showMessage("Wallet disconnected from PipOrbit.");
    } catch (error) {
      showMessage(
        `Wallet disconnected, but its saved address could not be removed: ${error instanceof Error ? error.message : "unknown storage error"}`,
        true,
      );
    }
  }

  async function transact(
    method: string,
    args: Parameters<typeof invoke>[2],
    done: string,
    onProgress?: (status: string, isError?: boolean) => void,
  ) {
    try {
      if (!address) {
        setAccountDialogOpen(true);
        onProgress?.("Connect a Varial Wallet to continue.", true);
        return false;
      }
      showMessage("Confirm the transaction in Varial Wallet…");
      await invoke(address, method, args, onProgress);
      await refresh();
      showMessage(done);
      onProgress?.(done);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "The transaction could not be processed.";
      showMessage(message, true);
      onProgress?.(message, true);
      return false;
    }
  }

  function executeOrder(side: TradeSide, kind: "Market" | PendingOrderType, volumeText: string, priceText: string) {
    if (!canTrade) {
      if (!address) setAccountDialogOpen(true);
      else showMessage(tradeDisabledReason);
      return;
    }
    const lots = Math.round(Number(volumeText) * 100);
    const trigger = kind === "Market" ? 0 : Math.round(Number(priceText) * 1e8);
    if (!(lots > 0 && lots <= 10_000) || (kind !== "Market" && !(trigger > 0))) return showMessage("Volume must be 0.01–100 lots and the order price must be valid.");
    const above = kind === "Buy Stop" || kind === "Sell Limit";
    void transact("request_open", [arg.addr(address), arg.sym(symbol), arg.bool(side === "Buy"), arg.i128(lots), arg.i128(orderLeverage), arg.i128(trigger), arg.bool(above),
      arg.i128(Math.round(Number(stopLoss || 0) * 1e8)), arg.i128(Math.round(Number(takeProfit || 0) * 1e8))],
      `${side} ${symbol} order recorded. The keeper will fill it at the next price.`);
  }

  function placeTicketOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const side = orderType === "Market" ? orderSide : orderType.startsWith("Buy") ? "Buy" : "Sell";
    executeOrder(side, orderType, orderVolume, orderPrice);
  }

  function closePosition(id: string) {
    void transact("request_close", [arg.u64(BigInt(id))], "Close request recorded. Waiting for the next price.");
  }

  function resetDemoSession() {
    refresh();
    showMessage("Account data refreshed from the contract.");
  }

  function downloadReport() {
    const rows = [
      ["Type", "ID", "Symbol", "Side / Type", "Volume (lots)", "Price", "Stop Loss", "Take Profit", "Profit (XLM)", "Time"],
      ...positions.map((position) => ["Open position", position.id, position.symbol, position.side, position.volume, position.entryPrice, position.stopLoss ?? "", position.takeProfit ?? "", position.profit, position.createdAt]),
      ...pendingOrders.map((order) => ["Pending order", order.id, order.symbol, order.orderType, order.volume, order.price, order.stopLoss ?? "", order.takeProfit ?? "", "", order.createdAt]),
      ...history.map((trade) => ["History", trade.id, trade.symbol, trade.side, trade.volume, trade.price, "", "", trade.profit, trade.closedAt]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `piporbit-demo-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    showMessage("Testnet account report downloaded as a CSV.");
  }

  function handleMenuAction(action: string) {
    setActiveMenu(null);
    if (action === "About PipOrbit") {
      setAboutDialogOpen(true);
      return;
    }
    if (action === "New Order") {
      setMobileSection("trade");
      return;
    }
    if (action === "Connect Wallet") {
      setAccountDialogOpen(true);
      return;
    }
    if (action === "Disconnect") {
      disconnectWallet();
      return;
    }
    if (action === "Depth of Market") {
      setShowDepth((current) => !current);
      return;
    }
    if (action === "Market Watch") {
      setWatchlistDialogOpen(true);
      return;
    }
    if (action === "Toolbox") {
      setActiveTerminalTab("Trade");
      setMobileSection("positions");
      return;
    }
    if (action === "Options") {
      setSettingsDialogOpen(true);
      return;
    }
    if (action === "Economic Calendar") {
      setActiveTerminalTab("Calendar");
      return;
    }
    if (action === "Indicators") {
      setShowMovingAverage((current) => !current);
      setShowRsi((current) => !current);
      return;
    }
    if (action === "Objects") {
      setShowTrendLine((current) => !current);
      return;
    }
    if (action === "Tile Windows" || action === "Cascade") {
      setChartFullscreen((current) => !current);
      return;
    }
    if (action === "Next Chart" || action === "New Chart") {
      const currentIndex = instruments.findIndex((item) => item.symbol === symbol);
      const nextInstrument = instruments[(currentIndex + 1) % instruments.length];
      if (nextInstrument) selectInstrument(nextInstrument.symbol);
      return;
    }
    if (action === "Candlesticks") setChartMode("Candles");
    else if (action === "Bar Chart") setChartMode("Bars");
    else if (action === "Line Chart") setChartMode("Line");
    else if (action === "Auto Scroll") setAutoScroll((current) => !current);
    else if (action === "Market feed notice") showMessage("Prices come from the MT5 feed; orders and balances are processed by the Soroban Testnet contract.");
    else showMessage(`${action}: available in the PipOrbit demo terminal.`);
  }

  return (
    <main className={`trading-app${darkMode ? " dark" : ""}`} aria-label="PipOrbit trading terminal">
      <header className="topbar">
        <div className="brand-area">
          <button className="mobile-menu-button" type="button" aria-label="Open navigation" onClick={() => setMobileSection("watchlist")}>
            <Menu size={19} />
          </button>
          <img className="brand-icon" src="/piporbit-icon.jpeg" alt="" aria-hidden="true" />
          <span className="brand-wordmark">
            Pip<span>Orbit</span>
          </span>
          <span className="terminal-edition">WEB TERMINAL</span>
        </div>
        <div className="topbar-center">
          <nav className="desktop-menus" aria-label="Main menu">
            {Object.keys(menuOptions).map((menu) => (
              <div className="menu-wrap" key={menu}>
                <button className={`menu-label ${activeMenu === menu ? "is-open" : ""}`} type="button" onClick={() => setActiveMenu(activeMenu === menu ? null : menu)}>
                  {menu}
                </button>
                {activeMenu === menu && (
                  <div className="menu-dropdown">
                    {menuOptions[menu]?.map((action) => (
                      <button key={action} type="button" onClick={() => handleMenuAction(action)}>{action}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>
          <div className="top-status"><span className={activeInstrument.quoteLive ? "pulse-dot" : "muted-dot"} /> {activeInstrument.quoteLive ? "MT5 FEED LIVE" : activeInstrument.quoteFresh ? "MT5 LAST QUOTE" : market.source === "replay" ? "REPLAY FEED" : "FEED OFFLINE"} <span className="status-divider">·</span> Trading on Soroban Testnet</div>
        </div>
        <div className="topbar-actions">
          <button className="icon-button notification-button" type="button" aria-label="Notifications" title="Notifications" onClick={() => showMessage("There are no new notifications in this demo session.")}><Bell size={17} /><span className="notification-dot" /></button>
          <button className="account-selector" type="button" onClick={() => setAccountDialogOpen(true)}>
            <span className="account-avatar">S</span>
            <span className="account-copy"><strong>{address ? `${address.slice(0, 4)}…${address.slice(-4)}` : "Connect Wallet"}</strong><small>Stellar Testnet · {address ? "Wallet connected" : "Wallet required"}</small></span>
            <ChevronDown size={14} />
          </button>
          <button className="icon-button settings-button" type="button" aria-label="Settings" title="Settings" onClick={() => setSettingsDialogOpen(true)}><Settings size={17} /></button>
        </div>
      </header>

      <div className="toolbar-row">
        <div className="toolbar-group primary-tools">
          <button className="toolbar-action new-order-action" type="button" onClick={() => setMobileSection("trade")}><Plus size={15} /><span>New Order</span></button>
          <span className="toolbar-separator" />
          <ToolbarButton icon={PanelLeft} label="Market Watch" active={mobileSection === "watchlist"} onClick={() => setMobileSection("watchlist")} />
          <ToolbarButton icon={Grid2X2} label="Arrange chart window" onClick={() => setChartFullscreen((current) => !current)} />
          <ToolbarButton icon={Crosshair} label="Crosshair" active={showCrosshair} onClick={() => setShowCrosshair((current) => !current)} />
          <ToolbarButton icon={LineChart} label="Trendline" active={showTrendLine} onClick={() => setShowTrendLine((current) => !current)} />
          <span className="toolbar-separator" />
          <ToolbarButton icon={CandlestickChart} label="Candlestick chart" active={chartMode === "Candles"} onClick={() => setChartMode("Candles")} />
          <ToolbarButton icon={Activity} label="Line chart" active={chartMode === "Line"} onClick={() => setChartMode("Line")} />
          <ToolbarButton icon={SlidersHorizontal} label="Indicators" active={showMovingAverage || showRsi} onClick={() => { setShowMovingAverage((current) => !current); setShowRsi((current) => !current); }} />
          <div className="timeframe-tools" aria-label="Chart time range">
            {timeframes.map((period) => <button key={period} type="button" className={`timeframe-button ${timeframe === period ? "is-selected" : ""}`} onClick={() => setTimeframe(period)}>{period}</button>)}
          </div>
        </div>
        <div className="toolbar-group secondary-tools">
          <button className="icon-button compact-icon" type="button" aria-label="Download report" title="Download report" onClick={downloadReport}><Download size={15} /></button>
          <button className="icon-button compact-icon" type="button" aria-label={chartFullscreen ? "Shrink chart" : "Expand chart"} title={chartFullscreen ? "Shrink chart" : "Expand chart"} onClick={() => setChartFullscreen((current) => !current)}>{chartFullscreen ? <Minimize2 size={15} /> : <Expand size={15} />}</button>
        </div>
      </div>

      <div className="workspace" data-mobile-section={mobileSection}>
        <aside className="market-panel" aria-label="Market Watch">
          <div className="panel-heading">
            <div><span className="eyebrow">MARKETS</span><h2>Market Watch</h2></div>
            <button className="icon-button small-icon" type="button" aria-label="Market Watch menu" onClick={() => setWatchlistDialogOpen(true)}><MoreHorizontal size={17} /></button>
          </div>
          <div className="watch-search"><Search size={14} /><input aria-label="Search instruments" placeholder="Search symbols…" value={search} onChange={(event) => setSearch(event.currentTarget.value)} /><kbd>⌘ K</kbd></div>
          <div className="category-tabs" role="tablist" aria-label="Instrument categories">
            {categories.map((item) => <button key={item} type="button" role="tab" aria-selected={category === item} className={category === item ? "is-active" : ""} onClick={() => setCategory(item)}>{item}</button>)}
          </div>
          <div className="market-columns"><span>Symbol</span><span>Bid / Ask</span></div>
          <div className="symbol-list">
            {filteredInstruments.map((instrument) => (
              <button key={instrument.symbol} type="button" className={`symbol-row ${symbol === instrument.symbol ? "is-selected" : ""}`} aria-label={`Select ${instrument.symbol}`} onClick={() => selectInstrument(instrument.symbol)}>
                <span className="symbol-ident"><span className={`symbol-mark ${instrument.category.toLowerCase()}`}>{instrument.symbol.slice(0, 2)}</span><span className="symbol-label"><strong>{instrument.symbol}</strong><small>{instrument.label}</small></span></span>
                <span className="symbol-quote"><strong>{instrument.quoteFresh ? formatPrice(instrument.bid, instrument.digits) : "—"}</strong><small className={instrument.quoteFresh ? instrument.change >= 0 ? "positive-text" : "negative-text" : ""}>{instrument.quoteFresh ? `${instrument.change > 0 ? "+" : ""}${instrument.change.toFixed(2)}%` : "Waiting for feed"}</small></span>
              </button>
            ))}
            {filteredInstruments.length === 0 && <div className="empty-watchlist">No matching symbols.</div>}
          </div>
          <div className="watchlist-footer"><span><span className={activeInstrument.quoteFresh ? "live-dot" : "muted-dot"} />{activeInstrument.quoteLive ? "MT5 feed" : activeInstrument.quoteFresh ? "MT5 last quote" : "Feed unavailable"}</span><button type="button" onClick={() => setWatchlistDialogOpen(true)}><Plus size={13} /> Add</button></div>
          <div className="depth-mini">
            <div className="depth-heading"><span>DEPTH OF MARKET</span><button className="icon-button micro-icon" type="button" aria-label="Show depth of market" onClick={() => setShowDepth((current) => !current)}><ChevronDown size={13} /></button></div>
            {showDepth ? <DepthOfMarket snapshot={marketSnapshot} error={marketSnapshotError} forex={activeInstrument.category === "Forex"} /> : <button className="depth-open" type="button" onClick={() => setShowDepth(true)}>Liquidity info <ChevronRight size={13} /></button>}
          </div>
        </aside>

        <section className="center-panel" aria-label="Chart and terminal">
          <div className={`chart-panel${chartFullscreen ? " is-fullscreen" : ""}`}>
            <div className="chart-header">
              <div className="chart-instrument">
                <span className="chart-symbol-mark">{symbol.slice(0, 2)}</span>
                <span><strong>{symbol}</strong><small>{activeInstrument.label} · {timeframe} · MT5</small></span>
                <span className="chart-market-status"><span className={activeInstrument.quoteLive ? "live-dot" : "muted-dot"} /> {activeInstrument.quoteLive ? "FRESH QUOTE" : activeInstrument.quoteFresh ? "LAST MT5 QUOTE" : "WAITING FOR FEED"}</span>
              </div>
              <div className="chart-header-actions">
                <span className="chart-feed-badge"><span className="feed-dot" /> {activeInstrument.quoteFresh ? "MT5" : market.source === "replay" ? "REPLAY" : "OFFLINE"}</span>
                <ToolbarButton icon={Minus} label="Zoom out chart" onClick={() => setChartZoom((zoom) => Math.max(0.75, +(zoom - 0.1).toFixed(2)))} />
                <span className="zoom-value">{Math.round(chartZoom * 100)}%</span>
                <ToolbarButton icon={Plus} label="Zoom in chart" onClick={() => setChartZoom((zoom) => Math.min(1.5, +(zoom + 0.1).toFixed(2)))} />
                <ToolbarButton icon={Settings} label="Chart settings" onClick={() => setSettingsDialogOpen(true)} />
                <ToolbarButton icon={chartFullscreen ? Minimize2 : Expand} label={chartFullscreen ? "Shrink chart" : "Expand chart"} active={chartFullscreen} onClick={() => setChartFullscreen((current) => !current)} />
              </div>
            </div>
            <div className="quote-strip">
              <span className="quote-side sell"><small>SELL</small><strong>{activeInstrument.quoteFresh ? formatPrice(activeInstrument.bid, activeInstrument.digits) : "—"}</strong></span>
              <span className="quote-spread"><small>SPREAD</small><strong>{activeInstrument.quoteFresh ? activeInstrument.spread : "—"}</strong></span>
              <span className="quote-side buy"><small>BUY</small><strong>{activeInstrument.quoteFresh ? formatPrice(activeInstrument.ask, activeInstrument.digits) : "—"}</strong></span>
              <span className="chart-last-price"><span>LAST PRICE</span><strong>{activeInstrument.quoteFresh ? formatPrice(activeInstrument.bid, activeInstrument.digits) : "—"}</strong><em className={activeInstrument.change >= 0 ? "positive-text" : "negative-text"}>{activeInstrument.quoteFresh ? `${activeInstrument.change > 0 ? "+" : ""}${activeInstrument.change.toFixed(2)}%` : "—"}</em></span>
            </div>
            <div className="chart-canvas-wrap">
              <div className={`chart-canvas ${showCrosshair ? "crosshair-on" : ""} ${showGrid ? "grid-on" : "grid-off"}`}>
                {activeInstrument.quoteFresh && market.candles.length > 0
                  ? <MarketChart live={market.candles} instrument={activeInstrument} mode={chartMode} showMovingAverage={showMovingAverage} showVolume={showVolume} showTrendLine={showTrendLine} zoom={chartZoom} />
                  : <div className="chart-feed-placeholder" role="status">{marketError ? `Market data unavailable: ${marketError}` : market.candles.length === 0 ? "Waiting for MT5 candle data for this symbol and timeframe." : activeInstrument.quoteFresh ? "Displaying the latest available MT5 quote." : "Waiting for an MT5 quote."}</div>}
                <div className="chart-floating-controls"><button type="button" aria-label="Show grid" className={showGrid ? "active" : ""} onClick={() => setShowGrid((current) => !current)}><Grid2X2 size={13} /></button><button type="button" aria-label="Show volume" className={showVolume ? "active" : ""} onClick={() => setShowVolume((current) => !current)}><Activity size={13} /></button><button type="button" aria-label="Auto scroll" className={autoScroll ? "active" : ""} onClick={() => setAutoScroll((current) => !current)}><ArrowDownRight size={13} /></button></div>
                <div className="chart-time-labels"><span>08:00</span><span>09:00</span><span>10:00</span><span>11:00</span><span>12:00</span><span>13:00</span><span>14:00</span></div>
              </div>
            </div>
            {showRsi && <div className="rsi-panel"><span>RSI (14)</span><span className="muted-cell">Unavailable: RSI has not been calculated from MT5 candles.</span></div>}
            <div className="chart-bottom-bar"><span><Crosshair size={12} /> {showCrosshair ? "Crosshair on" : "Bid price"} · {activeInstrument.quoteFresh ? formatPrice(activeInstrument.bid, activeInstrument.digits) : "—"}</span><span><Clock3 size={12} /> {utcTime}</span><span className="auto-scroll-label"><span className={autoScroll ? "live-dot" : "muted-dot"} /> Auto scroll {autoScroll ? "on" : "off"}</span></div>
          </div>
          <TerminalWorkspace
            calendar={market.calendar}
            activeTab={activeTerminalTab}
            onTabChange={(tab) => setActiveTerminalTab(tab)}
            positions={positions}
            pendingOrders={pendingOrders}
            history={history}
            currentProfit={currentProfit}
            profitAvailable={profitAvailable}
            balance={balance}
            equity={equity}
            margin={margin}
            freeMargin={freeMargin}
            onClosePosition={closePosition}
            onCancelOrder={(id) => { void transact("cancel", [arg.u64(BigInt(id))], "Pending order cancelled."); }}
            onReset={resetDemoSession}
          />
        </section>

        <aside className="order-panel" aria-label="Order panel">
          <div className="panel-heading order-heading">
            <div><span className="eyebrow">EXECUTION</span><h2>New Order</h2></div>
            <button className="icon-button small-icon" type="button" aria-label="Order options" onClick={() => showMessage("Orders are sent to the PipOrbit contract after approval in Varial.")}><Ellipsis size={17} /></button>
          </div>
          <div className="order-symbol-select"><div className="order-symbol-badge">{symbol.slice(0, 2)}</div><div><strong>{symbol}</strong><small>{activeInstrument.label}</small></div><button type="button" aria-label="Choose a symbol from Market Watch" onClick={() => setMobileSection("watchlist")}><ChevronDown size={15} /></button></div>
          <div className="order-quote-pair"><div><small>BID</small><strong className="sell-color">{activeInstrument.quoteFresh ? formatPrice(activeInstrument.bid, activeInstrument.digits) : "—"}</strong></div><div><small>ASK</small><strong className="buy-color">{activeInstrument.quoteFresh ? formatPrice(activeInstrument.ask, activeInstrument.digits) : "—"}</strong></div><span>Spread {activeInstrument.quoteFresh ? activeInstrument.spread : "—"}</span></div>
          <form className="order-form" onSubmit={placeTicketOrder}>
            <label className="field-label" htmlFor="order-type">Order type</label>
            <div className="select-wrap"><select id="order-type" value={orderType} onChange={(event) => setOrderType(event.currentTarget.value as "Market" | PendingOrderType)}><option value="Market">Market Execution</option>{pendingTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select><ChevronDown size={14} /></div>
            <div className="form-two-column">
              <label className="form-field"><span>Volume <small>lots</small></span><span className="number-input-wrap"><input aria-label="Order volume in lots" inputMode="decimal" type="number" min="0.01" step="0.01" value={orderVolume} onChange={(event) => setOrderVolume(event.currentTarget.value)} /><span className="stepper"><button type="button" aria-label="Decrease order volume" onClick={() => setOrderVolume((value) => String(Math.max(0.01, Number(value || 0.01) - 0.01).toFixed(2)))}><Minus size={10} /></button><button type="button" aria-label="Increase order volume" onClick={() => setOrderVolume((value) => String((Number(value || 0) + 0.01).toFixed(2)))}><Plus size={10} /></button></span></span></label>
              <label className="form-field price-field"><span>Price <small>{orderType === "Market" ? "market" : "limit"}</small></span><input aria-label="Order price" type="number" step={activeInstrument.digits === 2 ? "0.01" : "0.00001"} value={orderPrice} onChange={(event) => setOrderPrice(event.currentTarget.value)} disabled={orderType === "Market"} /></label>
            </div>
            <div className="form-field leverage-field">
              <div className="leverage-field-label">
                <span>Leverage</span>
                <strong aria-live="polite">1:{orderLeverage}</strong>
                <small>max. {maxLeverage ?? 100}x</small>
              </div>
              <Slider
                aria-label="Order leverage"
                className="leverage-slider"
                min={1}
                max={maxLeverage ?? 100}
                step={1}
                value={[orderLeverage]}
                onValueChange={(values) => {
                  const value = values[0];
                  if (value !== undefined) setOrderLeverage(value);
                }}
                disabled={maxLeverage === null}
              />
              <div className="leverage-range-labels"><span>1x</span><span>{maxLeverage ?? 100}x</span></div>
            </div>
            <div className="form-two-column risk-fields">
              <label className="form-field"><span>Stop Loss <small>optional</small></span><input aria-label="Stop Loss" type="number" step={activeInstrument.digits === 2 ? "0.01" : "0.00001"} placeholder="0.00000" value={stopLoss} onChange={(event) => setStopLoss(event.currentTarget.value)} /></label>
              <label className="form-field"><span>Take Profit <small>optional</small></span><input aria-label="Take Profit" type="number" step={activeInstrument.digits === 2 ? "0.01" : "0.00001"} placeholder="0.00000" value={takeProfit} onChange={(event) => setTakeProfit(event.currentTarget.value)} /></label>
            </div>
            <label className="field-label comment-label" htmlFor="order-comment">Comment</label>
            <input id="order-comment" className="comment-input" placeholder="Add an optional note" />
            {orderType === "Market" && <div className={`market-execution-note${canTrade ? "" : " feed-warning"}`}><ShieldCheck size={14} /><span>{canTrade ? "Order is signed with Varial and sent to the Soroban contract." : tradeDisabledReason}</span></div>}
            {orderType !== "Market" && <div className="pending-note"><Clock3 size={14} /><span>{canTrade ? `${orderType} is stored in the contract; the keeper will monitor the price.` : tradeDisabledReason}</span></div>}
            <div className="order-buttons">
              {orderType === "Market" ? <>
                <button className="submit-sell" type="button" disabled={!canTrade} title={tradeDisabledReason || undefined} onClick={() => { setOrderSide("Sell"); executeOrder("Sell", "Market", orderVolume, orderPrice); }}><span>SELL</span><strong>{activeInstrument.quoteFresh ? formatPrice(activeInstrument.bid, activeInstrument.digits) : "—"}</strong></button>
                <button className="submit-buy" type="button" disabled={!canTrade} title={tradeDisabledReason || undefined} onClick={() => { setOrderSide("Buy"); executeOrder("Buy", "Market", orderVolume, orderPrice); }}><span>BUY</span><strong>{activeInstrument.quoteFresh ? formatPrice(activeInstrument.ask, activeInstrument.digits) : "—"}</strong></button>
              </> : <button className="submit-pending" type="submit" disabled={!canTrade} title={tradeDisabledReason || undefined}><span>Place {orderType}</span><ChevronRight size={16} /></button>}
            </div>
          </form>
          <div className="margin-estimate"><span>Used margin</span><strong>{formatMoney(margin)}</strong></div>
          <div className="order-disclaimer"><ShieldCheck size={13} /><span>XLM margin · leverage 1:{orderLeverage}. Profit fee {appFeeBps ?? "—"} bps; borrow {borrowFeeBpsPerDay ?? "—"} bps/day. No orders are sent to the MT5 broker.</span></div>
        </aside>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Mobile terminal navigation">
        <MobileNavButton icon={LineChart} label="Chart" active={mobileSection === "chart"} onClick={() => setMobileSection("chart")} />
        <MobileNavButton icon={List} label="Markets" active={mobileSection === "watchlist"} onClick={() => setMobileSection("watchlist")} />
        <MobileNavButton icon={Plus} label="Order" active={mobileSection === "trade"} onClick={() => setMobileSection("trade")} />
        <MobileNavButton icon={Wallet} label="Positions" active={mobileSection === "positions"} onClick={() => setMobileSection("positions")} />
      </nav>

      {accountDialogOpen && (
        <WalletDialog
          address={address}
          account={account}
          accountError={accountError}
          accountLoading={accountLoading}
          contractReady={contractReady}
          lpLockSeconds={lpLockSeconds ?? 3600}
          onClose={() => setAccountDialogOpen(false)}
          onConnect={async () => {
            walletActionStarted.current = true;
            const nextAddress = await connectWallet();
            setAddress(nextAddress);
            try {
              window.localStorage.setItem(WALLET_ADDRESS_KEY, nextAddress);
            } catch (error) {
              showMessage(
                `Wallet connected, but its address could not be saved: ${error instanceof Error ? error.message : "unknown storage error"}`,
                true,
              );
            }
            return nextAddress;
          }}
          onDisconnect={disconnectWallet}
          onAction={(method, amount, onProgress) =>
            transact(
              method,
              [arg.addr(address), arg.i128(amount)],
              "Transaction successful.",
              onProgress,
            )
          }
        />
      )}
      {settingsDialogOpen && <SettingsDialog darkMode={darkMode} onDarkModeChange={setDarkMode} showGrid={showGrid} onGridChange={setShowGrid} showVolume={showVolume} onVolumeChange={setShowVolume} showMovingAverage={showMovingAverage} onMovingAverageChange={setShowMovingAverage} showRsi={showRsi} onRsiChange={setShowRsi} onClose={() => setSettingsDialogOpen(false)} />}
      {watchlistDialogOpen && <WatchlistDialog symbols={watchlistSymbols} onChange={setWatchlistSymbols} onClose={() => setWatchlistDialogOpen(false)} />}
      {aboutDialogOpen && <AboutDialog onClose={() => setAboutDialogOpen(false)} />}
      {notice && (
        <div
          className={`toast-message${noticeIsError ? " is-error" : ""}`}
          role={noticeIsError ? "alert" : "status"}
        >
          <ShieldCheck size={16} />
          <span>{notice}</span>
          <button type="button" aria-label="Close notification" onClick={() => setNotice("")}>
            <X size={14} />
          </button>
        </div>
      )}
    </main>
  );
}

function ToolbarButton({ icon: Icon, label, active = false, onClick }: { icon: LucideIcon; label: string; active?: boolean; onClick: () => void }) {
  return <button className={`toolbar-icon ${active ? "is-active" : ""}`} type="button" aria-label={label} title={label} onClick={onClick}><Icon size={15} strokeWidth={1.8} /></button>;
}

function AboutDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop about-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
      >
        <div className="dialog-heading about-dialog-heading">
          <div>
            <span className="eyebrow">PIPORBIT</span>
            <h2 id="about-dialog-title">About PipOrbit</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close About PipOrbit" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="about-dialog-content">
          <p className="about-dialog-lead">
            Forex perpetuals onchain across a multichain roadmap, beginning with XLM on Stellar.
          </p>
          <h3>The platform</h3>
          <p>
            PipOrbit is a multichain forex perpetuals platform. Its first planned session uses XLM
            on Stellar, followed by USDC sessions on Stellar, Solana, Near Protocol, and Base.
          </p>
          <p>
            PipOrbit's first phase operates on testnet, with a later mainnet phase planned. Traders
            can open long or short positions using XLM or USDC as margin and leverage, without a
            broker acting as the counterparty. Positions trade against a liquidity pool funded by
            liquidity providers (LPs).
          </p>
          <h3>Roadmap sessions</h3>
          <ol>
            <li><strong>First:</strong> XLM on Stellar</li>
            <li><strong>Second:</strong> USDC on Stellar</li>
            <li><strong>Third:</strong> USDC on Solana</li>
            <li><strong>Fourth:</strong> USDC on Near Protocol</li>
            <li><strong>Fifth:</strong> USDC on Base</li>
          </ol>
          <h3>Network phases</h3>
          <p>The first phase is testnet. The second phase is planned for mainnet.</p>
          <h3>Creator and community</h3>
          <dl className="about-dialog-details">
            <div><dt>Created by</dt><dd>Kareem, 2026</dd></div>
            <div><dt>X</dt><dd><a href="https://x.com/piporbit_FX" target="_blank" rel="noreferrer">https://x.com/piporbit_FX</a></dd></div>
            <div><dt>Telegram</dt><dd><a href="https://t.me/dqkrm2010" target="_blank" rel="noreferrer">https://t.me/dqkrm2010</a></dd></div>
            <div><dt>Community</dt><dd><a href="https://t.me/+OO25X8_oLCphMzI1" target="_blank" rel="noreferrer">https://t.me/+OO25X8_oLCphMzI1</a></dd></div>
          </dl>
        </div>
      </section>
    </div>
  );
}

function MobileNavButton({ icon: Icon, label, active, onClick }: { icon: LucideIcon; label: string; active: boolean; onClick: () => void }) {
  return <button className={`mobile-nav-item ${active ? "is-active" : ""}`} type="button" aria-label={label} aria-current={active ? "page" : undefined} onClick={onClick}><Icon size={18} /><span>{label}</span></button>;
}

function MarketChart({ live, instrument, mode, showMovingAverage, showVolume, showTrendLine, zoom }: { live: Candle[]; instrument: Instrument; mode: ChartMode; showMovingAverage: boolean; showVolume: boolean; showTrendLine: boolean; zoom: number }) {
  const high = Math.max(...live.map((c) => c.high));
  const low = Math.min(...live.map((c) => c.low));
  const candles = live;
  const midpoint = (high + low) / 2;
  const range = (high - low) / 1.8 || midpoint * 0.001;
  const y = (price: number) => 26 + ((midpoint + range - price) / (range * 2)) * 286;
  const x = (index: number) => 50 + index * 13.1;
  const closePoints = candles.map((candle, index) => `${x(index)},${y(candle.close)}`).join(" ");
  const maPoints = candles.map((_, index) => {
    const recent = candles.slice(Math.max(0, index - 7), index + 1);
    const average = recent.reduce((sum, candle) => sum + candle.close, 0) / recent.length;
    return `${x(index)},${y(average)}`;
  }).join(" ");
  const scaleLabels = Array.from({ length: 6 }, (_, index) => midpoint + range - (index * (range * 2)) / 5);
  const currentY = y(instrument.bid);

  return (
    <svg className="market-chart-svg" viewBox="0 0 760 420" preserveAspectRatio="none" role="img" aria-label={`${instrument.symbol} ${mode.toLowerCase()} chart from MT5 market data`}>
      <defs><clipPath id="chart-plot-clip"><rect x="48" y="20" width="648" height="323" /></clipPath></defs>
      {scaleLabels.map((price, index) => <g key={`h-${index}`}><line className="chart-grid-line" x1="48" x2="698" y1={26 + index * 57.2} y2={26 + index * 57.2} /><text className="chart-axis-label" x="704" y={30 + index * 57.2}>{formatPrice(price, instrument.digits)}</text></g>)}
      {[0, 1, 2, 3, 4, 5, 6].map((index) => <line key={`v-${index}`} className="chart-grid-line vertical" x1={50 + index * 108} x2={50 + index * 108} y1="22" y2="343" />)}
      <g clipPath="url(#chart-plot-clip)" transform={`translate(${380 * (1 - zoom)}, 0) scale(${zoom}, 1)`}>
        {mode === "Line" ? <polyline className="chart-line-path" points={closePoints} /> : candles.map((candle, index) => {
          const isUp = candle.close >= candle.open;
          const candleX = x(index);
          if (mode === "Bars") return <g key={`bar-${index}`} className={isUp ? "bullish-candle" : "bearish-candle"}><line x1={candleX} x2={candleX} y1={y(candle.high)} y2={y(candle.low)} /><line x1={candleX - 4.5} x2={candleX} y1={y(candle.open)} y2={y(candle.open)} /><line x1={candleX} x2={candleX + 4.5} y1={y(candle.close)} y2={y(candle.close)} /></g>;
          return <g key={`candle-${index}`} className={isUp ? "bullish-candle" : "bearish-candle"}><line className="candle-wick" x1={candleX} x2={candleX} y1={y(candle.high)} y2={y(candle.low)} /><rect className="candle-body" x={candleX - 3.5} y={Math.min(y(candle.open), y(candle.close))} width="7" height={Math.max(1.4, Math.abs(y(candle.open) - y(candle.close)))} rx="0.8" /></g>;
        })}
        {mode !== "Line" && showMovingAverage && <polyline className="moving-average-path" points={maPoints} />}
        {showTrendLine && <line className="trend-line-overlay" x1="62" y1="275" x2="675" y2="108" />}
        <line className="current-price-line" x1="48" x2="698" y1={currentY} y2={currentY} />
        {showVolume && candles.map((candle, index) => <rect key={`volume-${index}`} className={candle.close >= candle.open ? "volume-up" : "volume-down"} x={x(index) - 3.2} y={347 - candle.volume} width="6.4" height={candle.volume} rx="1" />)}
      </g>
      <rect className="price-label-box" x="698" y={currentY - 9} width="61" height="18" rx="3" /><text className="current-price-label" x="703" y={currentY + 3.5}>{formatPrice(instrument.bid, instrument.digits)}</text>
      <text className="volume-label" x="52" y="363">VOL</text>
      <text className="volume-label" x="630" y="363">MT5 FEED</text>
    </svg>
  );
}

function DepthOfMarket({ snapshot, error, forex }: { snapshot: MarketSnapshot | null; error: string | undefined; forex: boolean }) {
  if (!forex) return <div className="depth-unavailable">The contract liquidity snapshot is only available for forex markets.</div>;
  if (!snapshot) return <div className="depth-unavailable" role={error ? "alert" : "status"}>{error ?? "Loading the on-chain liquidity snapshot…"}</div>;

  const combined = [
    { label: "LP + Buy volume", volume: snapshot.longNotional, total: snapshot.pool + snapshot.longNotional, color: "buy", side: "Buy" },
    { label: "LP + Sell volume", volume: snapshot.shortNotional, total: snapshot.pool + snapshot.shortNotional, color: "sell", side: "Sell" },
  ];
  const max = combined.reduce((largest, item) => item.total > largest ? item.total : largest, snapshot.pool);
  const width = (value: bigint) => max > 0n ? Number(value * 10_000n / max) / 100 : 0;
  const formatXlm = (value: bigint) =>
    `${(Number(value) / 1e7).toLocaleString("en-US", { maximumFractionDigits: 2 })} XLM`;

  return (
    <div className="liquidity-chart" aria-label="On-chain liquidity snapshot">
      <div className="liquidity-row">
        <div className="liquidity-label"><span>Total LP liquidity</span><strong>{formatXlm(snapshot.pool)}</strong></div>
        <div className="liquidity-track" role="img" aria-label={`LP liquidity ${formatXlm(snapshot.pool)}`}>
          <span className="liquidity-fill lp" style={{ width: `${width(snapshot.pool)}%` }} />
        </div>
        <small>Free {formatXlm(snapshot.pool - snapshot.reserved)} · reserved {formatXlm(snapshot.reserved)}</small>
      </div>
      {combined.map(({ label, volume, total, color, side }) => (
        <div className="liquidity-row" key={label}>
          <div className="liquidity-label"><span>{label}</span><strong>{formatXlm(total)}</strong></div>
          <div className="liquidity-track" role="img" aria-label={`${label} total ${formatXlm(total)}`}>
            <span className="liquidity-fill lp" style={{ width: `${width(snapshot.pool)}%` }} />
            <span className={`liquidity-fill ${color}`} style={{ width: `${width(volume)}%` }} />
          </div>
          <small>LP {formatXlm(snapshot.pool)} + {side} {formatXlm(volume)}</small>
        </div>
      ))}
      <small>Buy/Sell notional is combined with total LP liquidity; this is not the pool's free balance. Source: Soroban contract · LP shares {formatXlm(snapshot.shares)}.</small>
    </div>
  );
}

function TerminalWorkspace({ calendar, activeTab, onTabChange, positions, pendingOrders, history, currentProfit, profitAvailable, balance, equity, margin, freeMargin, onClosePosition, onCancelOrder, onReset }: { calendar: CalendarItem[]; activeTab: TerminalTab; onTabChange: (tab: TerminalTab) => void; positions: PositionView[]; pendingOrders: MockPendingOrder[]; history: MockClosedTrade[]; currentProfit: number; profitAvailable: boolean; balance: number; equity: number | null; margin: number; freeMargin: number | null; onClosePosition: (id: string) => void; onCancelOrder: (id: string) => void; onReset: () => void }) {
  return (
    <section className="terminal-panel" aria-label="Toolbox">
      <div className="terminal-tabs-row">
        <div className="terminal-tabs" role="tablist" aria-label="Panel terminal">
          {terminalTabs.map((tab) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-selected" : ""} onClick={() => onTabChange(tab)}>{tab === "Trade" ? `Trade ${positions.length + pendingOrders.length || ""}` : tab}{tab === "Trade" && <span className="terminal-tab-dot" />}</button>)}
        </div>
        <div className="terminal-panel-actions"><button className="icon-button small-icon" type="button" aria-label="Refresh account data" title="Refresh account data" onClick={onReset}><Activity size={14} /></button><button className="icon-button small-icon" type="button" aria-label="Toolbox menu" title="Toolbox menu" onClick={() => onTabChange("History")}><Ellipsis size={16} /></button></div>
      </div>
      <div className="terminal-content">
        {activeTab === "Trade" && <TradeTable positions={positions} pendingOrders={pendingOrders} onClosePosition={onClosePosition} onCancelOrder={onCancelOrder} />}
        {activeTab === "Exposure" && <ExposureTable positions={positions} currentProfit={profitAvailable ? currentProfit : null} />}
        {activeTab === "History" && <HistoryTable trades={history} />}
        {activeTab === "News" && <InfoPanel icon={Globe} title="Market news" description="Economic news is not connected to the PipOrbit demo account." action="Economic calendar" />}
        {activeTab === "Mailbox" && <InfoPanel icon={FileText} title="PipOrbit mailbox is empty" description="PipOrbit is not connected to an MT5 broker mailbox." action="No broker" />}
        {activeTab === "Calendar" && <div className="table-scroll"><table className="trade-table"><thead><tr><th>Server time</th><th>Currency</th><th>Event</th><th>Impact</th></tr></thead><tbody>{calendar.length ? calendar.map((c, i) => <tr key={i}><td>{c.time}</td><td>{c.currency}</td><td>{c.name}</td><td>{c.high ? "High" : "Medium"}</td></tr>) : <tr><td colSpan={4}>No calendar data available from MT5.</td></tr>}</tbody></table></div>}
      </div>
      <div className="account-summary-bar"><div><span>Balance</span><strong>{formatMoney(balance)}</strong></div><div><span>Equity (est.)</span><strong>{formatMoney(equity)}</strong></div><div><span>Margin</span><strong>{formatMoney(margin)}</strong></div><div><span>Free margin</span><strong>{formatMoney(freeMargin)}</strong></div><div className="summary-profit"><span>Profit (est.)</span><strong className={!profitAvailable ? "muted-cell" : currentProfit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(profitAvailable ? currentProfit : null)}</strong></div><span className="currency-label">XLM</span></div>
    </section>
  );
}

function TradeTable({ positions, pendingOrders, onClosePosition, onCancelOrder }: { positions: PositionView[]; pendingOrders: MockPendingOrder[]; onClosePosition: (id: string) => void; onCancelOrder: (id: string) => void }) {
  return (
    <>
      <div className="table-scroll">
        <table className="trade-table position-table">
          <thead><tr><th>Symbol</th><th>Order</th><th>Time</th><th>Type</th><th>Volume</th><th>Price</th><th>S / L</th><th>T / P</th><th>Current price</th><th>Profit</th><th></th></tr></thead>
          <tbody>
            {positions.map((position) => <tr key={position.id}><td><span className="table-symbol"><span className="table-symbol-dot" />{position.symbol}</span></td><td className="muted-cell">{position.id}</td><td>{position.createdAt}</td><td><span className={`side-pill ${position.side.toLowerCase()}`}>{position.side === "Buy" ? "buy" : "sell"}</span></td><td>{position.volume.toFixed(2)}</td><td>{formatPrice(position.entryPrice, position.symbol === "XAUUSD" ? 2 : 5)}</td><td className="muted-cell">{position.stopLoss ? formatPrice(position.stopLoss, 5) : "—"}</td><td className="muted-cell">{position.takeProfit ? formatPrice(position.takeProfit, 5) : "—"}</td><td>{position.currentPrice === null ? "—" : formatPrice(position.currentPrice, position.symbol === "XAUUSD" ? 2 : 5)}</td><td className={position.profit === null ? "muted-cell" : position.profit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(position.profit)}</td><td><button className="close-position-button" type="button" aria-label={`Close position ${position.id}`} onClick={() => onClosePosition(position.id)}><X size={13} /></button></td></tr>)}
            {pendingOrders.map((order) => <tr key={order.id}><td><span className="table-symbol"><span className="table-symbol-dot pending-dot" />{order.symbol}</span></td><td className="muted-cell">{order.id}</td><td>{order.createdAt}</td><td><span className={`side-pill ${order.side.toLowerCase()}`}>{order.orderType}</span></td><td>{order.volume.toFixed(2)}</td><td>{formatPrice(order.price, order.symbol === "XAUUSD" ? 2 : 5)}</td><td className="muted-cell">{order.stopLoss ? formatPrice(order.stopLoss, 5) : "—"}</td><td className="muted-cell">{order.takeProfit ? formatPrice(order.takeProfit, 5) : "—"}</td><td className="muted-cell">—</td><td className="muted-cell">Pending · keeper</td><td><button className="close-position-button" type="button" aria-label={`Cancel order ${order.id}`} onClick={() => onCancelOrder(order.id)}><X size={13} /></button></td></tr>)}
            {positions.length === 0 && pendingOrders.length === 0 && <tr><td className="empty-table" colSpan={11}>No positions or pending orders in this demo session.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mobile-position-list" aria-label="Open positions and pending orders">
        <div className="mobile-position-heading"><strong>Open positions</strong><span>{positions.length} positions · {pendingOrders.length} pending</span></div>
        {positions.map((position) => (
          <article className="mobile-position-card" key={`mobile-${position.id}`}>
            <div className="mobile-position-card-heading">
              <span className="mobile-position-instrument"><span className="table-symbol-dot" /><span><strong>{position.symbol}</strong><small>{position.id} · {position.createdAt}</small></span></span>
              <span className={`side-pill ${position.side.toLowerCase()}`}>{position.side === "Buy" ? "BUY" : "SELL"}</span>
            </div>
            <div className="mobile-position-metrics">
              <div><small>Volume</small><strong>{position.volume.toFixed(2)} lot</strong></div>
              <div><small>Entry price</small><strong>{formatPrice(position.entryPrice, position.symbol === "XAUUSD" ? 2 : 5)}</strong></div>
              <div><small>Profit</small><strong className={position.profit === null ? "muted-cell" : position.profit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(position.profit)}</strong></div>
            </div>
            <div className="mobile-position-risk"><span>S/L <strong>{position.stopLoss ? formatPrice(position.stopLoss, position.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span><span>T/P <strong>{position.takeProfit ? formatPrice(position.takeProfit, position.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span></div>
            <button className="mobile-position-close" type="button" aria-label={`Close position ${position.id}`} onClick={() => onClosePosition(position.id)}><X size={14} /> Close position</button>
          </article>
        ))}
        {pendingOrders.map((order) => (
          <article className="mobile-position-card pending-position-card" key={`mobile-${order.id}`}>
            <div className="mobile-position-card-heading">
              <span className="mobile-position-instrument"><span className="table-symbol-dot pending-dot" /><span><strong>{order.symbol}</strong><small>{order.id} · {order.createdAt}</small></span></span>
              <span className={`side-pill ${order.side.toLowerCase()}`}>{order.orderType}</span>
            </div>
            <div className="mobile-position-metrics">
              <div><small>Volume</small><strong>{order.volume.toFixed(2)} lot</strong></div>
              <div><small>Order price</small><strong>{formatPrice(order.price, order.symbol === "XAUUSD" ? 2 : 5)}</strong></div>
              <div><small>Status</small><strong>Pending</strong></div>
            </div>
            <div className="mobile-position-risk"><span>S/L <strong>{order.stopLoss ? formatPrice(order.stopLoss, order.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span><span>T/P <strong>{order.takeProfit ? formatPrice(order.takeProfit, order.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span></div>
            <div className="mobile-pending-actions"><button type="button" aria-label={`Cancel order ${order.id}`} onClick={() => onCancelOrder(order.id)}><X size={13} /> Cancel</button></div>
          </article>
        ))}
        {positions.length === 0 && pendingOrders.length === 0 && <p className="mobile-position-empty">No demo positions yet. Create an order from the Order tab to get started.</p>}
      </div>
    </>
  );
}

function ExposureTable({ positions, currentProfit }: { positions: PositionView[]; currentProfit: number | null }) {
  const buyVolume = positions.filter((position) => position.side === "Buy").reduce((sum, position) => sum + position.volume, 0);
  const sellVolume = positions.filter((position) => position.side === "Sell").reduce((sum, position) => sum + position.volume, 0);
  return <div className="exposure-view"><div className="exposure-head"><span>Instrument</span><span>Buy (lots)</span><span>Sell (lots)</span><span>Net exposure</span><span>Profit</span></div>{positions.length === 0 ? <p className="empty-table">No exposure yet.</p> : <div className="exposure-row"><strong>Position summary</strong><span>{buyVolume.toFixed(2)}</span><span>{sellVolume.toFixed(2)}</span><span>{(buyVolume - sellVolume).toFixed(2)} lots</span><strong className={currentProfit === null ? "muted-cell" : currentProfit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(currentProfit)}</strong></div>}</div>;
}

function HistoryTable({ trades }: { trades: MockClosedTrade[] }) {
  return <div className="table-scroll"><table className="trade-table history-table"><thead><tr><th>Symbol</th><th>Close time</th><th>Type</th><th>Volume</th><th>Price</th><th>Commission</th><th>Profit</th></tr></thead><tbody>{trades.map((trade) => <tr key={`${trade.id}-${trade.closedAt}`}><td><span className="table-symbol"><span className="table-symbol-dot" />{trade.symbol}</span></td><td>{trade.closedAt}</td><td><span className={`side-pill ${trade.side.toLowerCase()}`}>{trade.side.toLowerCase()}</span></td><td>{trade.volume.toFixed(2)}</td><td>{formatPrice(trade.price, trade.symbol === "XAUUSD" ? 2 : 5)}</td><td>{formatMoney(trade.commission)}</td><td className={trade.profit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(trade.profit)}</td></tr>)}{trades.length === 0 && <tr><td className="empty-table" colSpan={7}>No closed trades in this demo session.</td></tr>}</tbody></table></div>;
}

function InfoPanel({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action: string }) {
  return <div className="info-panel"><span className="info-panel-icon"><Icon size={17} /></span><div><strong>{title}</strong><p>{description}</p></div><span className="info-panel-action">{action}</span></div>;
}

function SettingsDialog({ darkMode, onDarkModeChange, showGrid, onGridChange, showVolume, onVolumeChange, showMovingAverage, onMovingAverageChange, showRsi, onRsiChange, onClose }: { darkMode: boolean; onDarkModeChange: (value: boolean) => void; showGrid: boolean; onGridChange: (value: boolean) => void; showVolume: boolean; onVolumeChange: (value: boolean) => void; showMovingAverage: boolean; onMovingAverageChange: (value: boolean) => void; showRsi: boolean; onRsiChange: (value: boolean) => void; onClose: () => void }) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">LOCAL PREFERENCES</span>
            <h2 id="settings-dialog-title">Terminal settings</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="settings-section">
          <h3>Theme</h3>
          <div className="theme-options" role="group" aria-label="Terminal theme">
            <button
              type="button"
              className={!darkMode ? "is-selected" : ""}
              aria-pressed={!darkMode}
              onClick={() => onDarkModeChange(false)}
            >
              Light
            </button>
            <button
              type="button"
              className={darkMode ? "is-selected" : ""}
              aria-pressed={darkMode}
              onClick={() => onDarkModeChange(true)}
            >
              Dark
            </button>
          </div>
        </div>
        <div className="settings-section">
          <h3>Chart display</h3>
          <label className="setting-row">
            Show grid
            <input
              type="checkbox"
              checked={showGrid}
              onChange={(event) => onGridChange(event.currentTarget.checked)}
            />
          </label>
          <label className="setting-row">
            Show volume
            <input
              type="checkbox"
              checked={showVolume}
              onChange={(event) => onVolumeChange(event.currentTarget.checked)}
            />
          </label>
          <label className="setting-row">
            Moving Average
            <input
              type="checkbox"
              checked={showMovingAverage}
              onChange={(event) => onMovingAverageChange(event.currentTarget.checked)}
            />
          </label>
          <label className="setting-row">
            RSI (14)
            <input
              type="checkbox"
              checked={showRsi}
              onChange={(event) => onRsiChange(event.currentTarget.checked)}
            />
          </label>
        </div>
        <div className="settings-section">
          <h3>On-chain execution</h3>
          <div className="dialog-simulation-banner">
            <ShieldCheck size={16} />
            <span>
              Transactions require approval in Varial Wallet on Stellar Testnet. Prices come from
              the MT5 feed; no orders are sent to a broker.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

function WatchlistDialog({ symbols, onChange, onClose }: { symbols: string[]; onChange: (symbols: string[]) => void; onClose: () => void }) {
  function toggleSymbol(symbol: string, selected: boolean) {
    onChange(selected ? [...new Set([...symbols, symbol])] : symbols.filter((item) => item !== symbol));
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="watchlist-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="watchlist-dialog-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">MARKET WATCH</span>
            <h2 id="watchlist-dialog-title">Manage instruments</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <p className="watchlist-help">
          Choose which instruments to display. On-chain trading is available for EURUSD, GBPUSD,
          USDCHF, and USDCAD after a Reflector cross-check. AUDUSD, NZDUSD, and USDJPY are quote-only.
        </p>
        <div className="watchlist-list">
          {fallbackInstruments.map((instrument) => (
            <label className="watchlist-row" key={instrument.symbol}>
              <span>
                <strong>
                  {instrument.symbol} · {instrument.category}
                </strong>
                <small>{instrument.label}</small>
              </span>
              <input
                type="checkbox"
                aria-label={`Show ${instrument.symbol}`}
                checked={symbols.includes(instrument.symbol)}
                onChange={(event) => toggleSymbol(instrument.symbol, event.currentTarget.checked)}
              />
            </label>
          ))}
        </div>
        <div className="watchlist-actions">
          <button type="button" onClick={() => onChange([])}>
            Remove all
          </button>
          <button
            type="button"
            onClick={() => onChange(fallbackInstruments.map((instrument) => instrument.symbol))}
          >
            Restore all
          </button>
          <button type="button" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
