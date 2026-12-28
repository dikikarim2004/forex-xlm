import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { arg, connectWallet, invoke } from "@/lib/stellar";
import { usePipOrbit, type Candle, type CalendarItem, type ChainPosition } from "@/lib/use-piporbit";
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
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";

import {
  closeMockPosition,
  createMockExecution,
  type MockClosedTrade,
  type MockExecution,
  type MockPendingOrder,
  type MockPosition,
  type PendingOrderType,
  type TradeSide,
} from "@/lib/mock-trading";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PipOrbit — Terminal trading forex" },
      {
        name: "description",
        content: "Terminal trading forex responsif untuk simulasi pasar, grafik, dan order.",
      },
      { property: "og:title", content: "PipOrbit — Terminal trading forex" },
      {
        property: "og:description",
        content: "Terminal trading forex responsif untuk simulasi pasar, grafik, dan order.",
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
};

const fallbackInstruments: Instrument[] = [
  { symbol: "EURUSD", label: "Euro / US Dollar", category: "Forex", bid: 1.08426, ask: 1.08438, digits: 5, change: 0.26, spread: "1.2" },
  { symbol: "GBPUSD", label: "British Pound / US Dollar", category: "Forex", bid: 1.27154, ask: 1.27168, digits: 5, change: 0.18, spread: "1.4" },
  { symbol: "USDJPY", label: "US Dollar / Japanese Yen", category: "Forex", bid: 157.322, ask: 157.337, digits: 3, change: -0.12, spread: "1.5" },
  { symbol: "USDCHF", label: "US Dollar / Swiss Franc", category: "Forex", bid: 0.89542, ask: 0.89558, digits: 5, change: 0.07, spread: "1.6" },
  { symbol: "AUDUSD", label: "Australian Dollar / US Dollar", category: "Forex", bid: 0.66584, ask: 0.66598, digits: 5, change: -0.09, spread: "1.4" },
  { symbol: "USDCAD", label: "US Dollar / Canadian Dollar", category: "Forex", bid: 1.37412, ask: 1.37429, digits: 5, change: 0.11, spread: "1.7" },
  { symbol: "NZDUSD", label: "New Zealand Dollar / US Dollar", category: "Forex", bid: 0.61362, ask: 0.61381, digits: 5, change: 0.04, spread: "1.9" },
  { symbol: "XAUUSD", label: "Gold / US Dollar", category: "Metals", bid: 2336.45, ask: 2336.72, digits: 2, change: -0.18, spread: "27" },
  { symbol: "XAGUSD", label: "Silver / US Dollar", category: "Metals", bid: 29.482, ask: 29.516, digits: 3, change: 0.31, spread: "3.4" },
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
  File: ["New Chart", "New Order", "Connect Demo Account", "Exit"],
  View: ["Market Watch", "Navigator", "Toolbox", "Depth of Market"],
  Insert: ["Indicators", "Objects", "Expert Advisors"],
  Chart: ["Candlesticks", "Bar Chart", "Line Chart", "Auto Scroll"],
  Tools: ["New Order", "Options", "Economic Calendar"],
  Window: ["Tile Windows", "Cascade", "Next Chart"],
  Help: ["User Guide", "About PipOrbit", "Simulation notice"],
};

function formatPrice(value: number, digits = 5) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatMoney(value: number) {
  return `${value.toFixed(2)} XLM`;
}

function TradingTerminal() {
  const [symbol, setSymbol] = useState("EURUSD");
  const [category, setCategory] = useState<MarketCategory>("Forex");
  const [search, setSearch] = useState("");
  const [timeframe, setTimeframe] = useState("H1");
  const [chartMode, setChartMode] = useState<ChartMode>("Candles");
  const [activeTerminalTab, setActiveTerminalTab] = useState<TerminalTab>("Trade");
  const [mobileSection, setMobileSection] = useState<MobileSection>("chart");
  const [showMovingAverage, setShowMovingAverage] = useState(true);
  const [showRsi, setShowRsi] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [showTrendLine, setShowTrendLine] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [chartZoom, setChartZoom] = useState(1);
  const [oneClick, setOneClick] = useState(true);
  const [chartFullscreen, setChartFullscreen] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [watchlistDialogOpen, setWatchlistDialogOpen] = useState(false);
  const [watchlistSymbols, setWatchlistSymbols] = useState<string[]>(fallbackInstruments.map((item) => item.symbol));
  const [address, setAddress] = useState("");
  const [orderType, setOrderType] = useState<"Market" | PendingOrderType>("Market");
  const [orderSide, setOrderSide] = useState<TradeSide>("Buy");
  const [orderVolume, setOrderVolume] = useState("0.10");
  const [quickVolume, setQuickVolume] = useState("0.10");
  const [orderPrice, setOrderPrice] = useState("1.08438");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [notice, setNotice] = useState("");
  const [showDepth, setShowDepth] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  const { market, account, refresh } = usePipOrbit(symbol, timeframe, address);
  const instruments: Instrument[] = fallbackInstruments.map((item) => {
    const q = market.quotes.find((quote) => quote.symbol === item.symbol);
    if (!q) return item;
    return { ...item, bid: q.bid, ask: q.ask, digits: q.digits, change: q.change, spread: ((q.ask - q.bid) * 10 ** (q.digits - 1)).toFixed(1) };
  });
  const activeInstrument = instruments.find((item) => item.symbol === symbol) ?? instruments[0]!;
  const [walletBalance, chainPositions, chainHistory] = account;
  const xlm = (v: bigint) => Number(v) / 1e7;
  const px = (v: bigint) => Number(v) / 1e8;
  const base = (p: ChainPosition) => ({ id: String(p.id), symbol: p.symbol, side: (p.long ? "Buy" : "Sell") as TradeSide, volume: Number(p.lots) / 100, stopLoss: p.sl ? px(p.sl) : null, takeProfit: p.tp ? px(p.tp) : null, createdAt: new Date(Number(p.ts) * 1000).toLocaleTimeString("id-ID") });
  const positions: MockPosition[] = chainPositions.filter((p) => p.filled).map((p) => {
    const q = instruments.find((item) => item.symbol === p.symbol)!;
    const raw = (xlm(p.notional) * ((p.long ? q.bid : q.ask) - px(p.entry)) / px(p.entry)) * (p.long ? 1 : -1);
    const profit = Math.max(-xlm(p.margin), Math.min(xlm(p.margin), raw));
    return { ...base(p), kind: "position", orderType: "Market", status: "open", price: px(p.entry), entryPrice: px(p.entry), profit };
  });
  const pendingOrders: MockPendingOrder[] = chainPositions.filter((p) => !p.filled).map((p) => ({
    ...base(p), kind: "pending", status: "pending", price: px(p.trigger),
    orderType: `${p.long ? "Buy" : "Sell"} ${p.above === p.long ? "Stop" : "Limit"}` as PendingOrderType,
  }));
  const history: MockClosedTrade[] = chainHistory.map((t) => ({ id: String(t.id), symbol: t.symbol, side: t.long ? "Buy" : "Sell", volume: Number(t.lots) / 100, price: px(t.exit), commission: 0, profit: xlm(t.pnl), closedAt: new Date(Number(t.ts) * 1000).toLocaleTimeString("id-ID") }));
  const currentProfit = positions.reduce((sum, position) => sum + position.profit, 0);
  const margin = chainPositions.filter((p) => p.filled).reduce((sum, p) => sum + xlm(p.margin), 0);
  const balance = xlm(walletBalance) + chainPositions.reduce((sum, p) => sum + xlm(p.margin), 0);
  const equity = balance + currentProfit;
  const freeMargin = xlm(walletBalance) + currentProfit;
  const filteredInstruments = instruments.filter((item) => {
    const matchesCategory = item.category === category;
    const matchesSearch = `${item.symbol} ${item.label}`.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch && watchlistSymbols.includes(item.symbol);
  });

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

  function selectInstrument(nextSymbol: string) {
    const nextInstrument = instruments.find((item) => item.symbol === nextSymbol);
    if (!nextInstrument) return;
    setSymbol(nextSymbol);
    setOrderPrice(formatPrice(nextInstrument.ask, nextInstrument.digits));
    setActiveMenu(null);
  }

  function showMessage(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  }

  async function transact(method: string, args: Parameters<typeof invoke>[2], done: string) {
    try {
      if (!address) { setAccountDialogOpen(true); return; }
      showMessage("Konfirmasi transaksi di Varial Wallet…");
      await invoke(address, method, args);
      refresh();
      showMessage(done);
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Transaksi tidak dapat diproses.");
    }
  }

  function executeOrder(side: TradeSide, kind: "Market" | PendingOrderType, volumeText: string, priceText: string) {
    const lots = Math.round(Number(volumeText) * 100);
    const trigger = kind === "Market" ? 0 : Math.round(Number(priceText) * 1e8);
    if (!(lots > 0) || (kind !== "Market" && !(trigger > 0))) return showMessage("Volume atau harga tidak valid.");
    const above = kind === "Buy Stop" || kind === "Sell Limit";
    void transact("request_open", [arg.addr(address || "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF"), arg.sym(symbol), arg.bool(side === "Buy"), arg.i128(lots), arg.i128(10), arg.i128(trigger), arg.bool(above),
      arg.i128(Math.round(Number(stopLoss || 0) * 1e8)), arg.i128(Math.round(Number(takeProfit || 0) * 1e8))],
      `Order ${side} ${symbol} tercatat. Keeper akan mengisinya dengan harga berikutnya.`);
  }

  function placeTicketOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const side = orderType === "Market" ? orderSide : orderType.startsWith("Buy") ? "Buy" : "Sell";
    executeOrder(side, orderType, orderVolume, orderPrice);
  }

  function handleQuickTrade(side: TradeSide) {
    if (!oneClick) {
      setOrderSide(side);
      setOrderType("Market");
      setMobileSection("trade");
      showMessage("Tinjau detail order di panel Order sebelum mengirim simulasi.");
      return;
    }
    executeOrder(side, "Market", quickVolume, orderPrice);
  }

  function closePosition(id: string) {
    void transact("request_close", [arg.u64(BigInt(id))], "Permintaan tutup tercatat. Menunggu harga berikutnya.");
  }

  function activatePendingOrder() {
    showMessage("Pending order diisi otomatis oleh keeper saat harga tercapai.");
  }

  function resetDemoSession() {
    refresh();
    showMessage("Data akun dimuat ulang dari kontrak.");
  }

  function downloadReport() {
    const rows = [
      ["Jenis", "ID", "Simbol", "Sisi / Tipe", "Volume lot", "Harga", "Stop Loss", "Take Profit", "Profit XLM", "Waktu"],
      ...positions.map((position) => ["Posisi terbuka", position.id, position.symbol, position.side, position.volume, position.entryPrice, position.stopLoss ?? "", position.takeProfit ?? "", position.profit, position.createdAt]),
      ...pendingOrders.map((order) => ["Pending", order.id, order.symbol, order.orderType, order.volume, order.price, order.stopLoss ?? "", order.takeProfit ?? "", "", order.createdAt]),
      ...history.map((trade) => ["Riwayat", trade.id, trade.symbol, trade.side, trade.volume, trade.price, "", "", trade.profit, trade.closedAt]),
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
    showMessage("Laporan simulasi berhasil diunduh sebagai CSV.");
  }

  function handleMenuAction(action: string) {
    setActiveMenu(null);
    if (action === "New Order") {
      setMobileSection("trade");
      return;
    }
    if (action === "Connect Demo Account") {
      setAccountDialogOpen(true);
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
    else if (action === "Simulation notice") showMessage("Semua saldo, harga, akun, dan transaksi di terminal ini hanya data simulasi.");
    else if (action === "Exit") showMessage("Sesi demo tetap terbuka; tutup tab browser untuk keluar.");
    else showMessage(`${action}: tersedia pada terminal PipOrbit demo.`);
  }

  return (
    <main className={`trading-app${darkMode ? " dark" : ""}`} aria-label="PipOrbit trading terminal">
      <header className="topbar">
        <div className="brand-area">
          <button className="mobile-menu-button" type="button" aria-label="Buka navigasi" onClick={() => setMobileSection("watchlist")}>
            <Menu size={19} />
          </button>
          <img className="brand-icon" src="/piporbit-icon.jpeg" alt="" aria-hidden="true" />
          <span className="brand-wordmark">
            Pip<span>Orbit</span>
          </span>
          <span className="terminal-edition">WEB TERMINAL</span>
        </div>
        <div className="topbar-center">
          <nav className="desktop-menus" aria-label="Menu utama">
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
          <div className="top-status"><span className="pulse-dot" /> SIMULASI AKTIF <span className="status-divider">·</span> tanpa koneksi broker</div>
        </div>
        <div className="topbar-actions">
          <button className="icon-button notification-button" type="button" aria-label="Notifikasi" title="Notifikasi" onClick={() => showMessage("Belum ada notifikasi baru pada sesi demo.")}><Bell size={17} /><span className="notification-dot" /></button>
          <button className="account-selector" type="button" onClick={() => setAccountDialogOpen(true)}>
            <span className="account-avatar">S</span>
            <span className="account-copy"><strong>{address ? `${address.slice(0, 4)}…${address.slice(-4)}` : "Hubungkan Varial"}</strong><small>Testnet · harga {market.source}</small></span>
            <ChevronDown size={14} />
          </button>
          <button className="icon-button settings-button" type="button" aria-label="Pengaturan" title="Pengaturan" onClick={() => setSettingsDialogOpen(true)}><Settings size={17} /></button>
        </div>
      </header>

      <div className="toolbar-row">
        <div className="toolbar-group primary-tools">
          <button className="toolbar-action new-order-action" type="button" onClick={() => setMobileSection("trade")}><Plus size={15} /><span>Order Baru</span></button>
          <span className="toolbar-separator" />
          <ToolbarButton icon={PanelLeft} label="Market Watch" active={mobileSection === "watchlist"} onClick={() => setMobileSection("watchlist")} />
          <ToolbarButton icon={Grid2X2} label="Atur jendela grafik" onClick={() => setChartFullscreen((current) => !current)} />
          <ToolbarButton icon={Crosshair} label="Crosshair" active={showCrosshair} onClick={() => setShowCrosshair((current) => !current)} />
          <ToolbarButton icon={LineChart} label="Garis tren" active={showTrendLine} onClick={() => setShowTrendLine((current) => !current)} />
          <span className="toolbar-separator" />
          <ToolbarButton icon={CandlestickChart} label="Grafik candlestick" active={chartMode === "Candles"} onClick={() => setChartMode("Candles")} />
          <ToolbarButton icon={Activity} label="Grafik garis" active={chartMode === "Line"} onClick={() => setChartMode("Line")} />
          <ToolbarButton icon={SlidersHorizontal} label="Indikator" active={showMovingAverage || showRsi} onClick={() => { setShowMovingAverage((current) => !current); setShowRsi((current) => !current); }} />
          <div className="timeframe-tools" aria-label="Rentang waktu grafik">
            {timeframes.map((period) => <button key={period} type="button" className={`timeframe-button ${timeframe === period ? "is-selected" : ""}`} onClick={() => setTimeframe(period)}>{period}</button>)}
          </div>
        </div>
        <div className="toolbar-group secondary-tools">
          <button className={`toggle-chip ${oneClick ? "is-active" : ""}`} type="button" onClick={() => setOneClick((current) => !current)}><Zap size={13} /> One-click trading <span className="toggle-dot" /></button>
          <button className="icon-button compact-icon" type="button" aria-label="Unduh laporan" title="Unduh laporan" onClick={downloadReport}><Download size={15} /></button>
          <button className="icon-button compact-icon" type="button" aria-label={chartFullscreen ? "Kecilkan grafik" : "Perluas grafik"} title={chartFullscreen ? "Kecilkan grafik" : "Perluas grafik"} onClick={() => setChartFullscreen((current) => !current)}>{chartFullscreen ? <Minimize2 size={15} /> : <Expand size={15} />}</button>
        </div>
      </div>

      <div className="workspace" data-mobile-section={mobileSection}>
        <aside className="market-panel" aria-label="Market Watch">
          <div className="panel-heading">
            <div><span className="eyebrow">PASAR</span><h2>Market Watch</h2></div>
            <button className="icon-button small-icon" type="button" aria-label="Menu Market Watch" onClick={() => setWatchlistDialogOpen(true)}><MoreHorizontal size={17} /></button>
          </div>
          <div className="watch-search"><Search size={14} /><input aria-label="Cari instrumen" placeholder="Cari simbol…" value={search} onChange={(event) => setSearch(event.currentTarget.value)} /><kbd>⌘ K</kbd></div>
          <div className="category-tabs" role="tablist" aria-label="Kategori instrumen">
            {categories.map((item) => <button key={item} type="button" role="tab" aria-selected={category === item} className={category === item ? "is-active" : ""} onClick={() => setCategory(item)}>{item}</button>)}
          </div>
          <div className="market-columns"><span>Simbol</span><span>Bid / Ask</span></div>
          <div className="symbol-list">
            {filteredInstruments.map((instrument) => (
              <button key={instrument.symbol} type="button" className={`symbol-row ${symbol === instrument.symbol ? "is-selected" : ""}`} aria-label={`Pilih ${instrument.symbol}`} onClick={() => selectInstrument(instrument.symbol)}>
                <span className="symbol-ident"><span className={`symbol-mark ${instrument.category.toLowerCase()}`}>{instrument.symbol.slice(0, 2)}</span><span className="symbol-label"><strong>{instrument.symbol}</strong><small>{instrument.label}</small></span></span>
                <span className="symbol-quote"><strong>{formatPrice(instrument.bid, instrument.digits)}</strong><small className={instrument.change >= 0 ? "positive-text" : "negative-text"}>{instrument.change > 0 ? "+" : ""}{instrument.change.toFixed(2)}%</small></span>
              </button>
            ))}
            {filteredInstruments.length === 0 && <div className="empty-watchlist">Tidak ada simbol yang cocok.</div>}
          </div>
          <div className="watchlist-footer"><span><span className="live-dot" /> Harga simulasi</span><button type="button" onClick={() => setWatchlistDialogOpen(true)}><Plus size={13} /> Tambah</button></div>
          <div className="depth-mini">
            <div className="depth-heading"><span>DEPTH OF MARKET</span><button className="icon-button micro-icon" type="button" aria-label="Tampilkan depth of market" onClick={() => setShowDepth((current) => !current)}><ChevronDown size={13} /></button></div>
            {showDepth ? <DepthOfMarket instrument={activeInstrument} /> : <button className="depth-open" type="button" onClick={() => setShowDepth(true)}>Tampilkan likuiditas <ChevronRight size={13} /></button>}
          </div>
        </aside>

        <section className="center-panel" aria-label="Grafik dan terminal">
          <div className={`chart-panel${chartFullscreen ? " is-fullscreen" : ""}`}>
            <div className="chart-header">
              <div className="chart-instrument">
                <span className="chart-symbol-mark">{symbol.slice(0, 2)}</span>
                <span><strong>{symbol}</strong><small>{activeInstrument.label} · {timeframe} · PipOrbit Demo</small></span>
                <span className="chart-market-status"><span className="live-dot" /> PASAR BUKA</span>
              </div>
              <div className="chart-header-actions">
                <span className="chart-feed-badge"><span className="feed-dot" /> SIMULASI</span>
                <ToolbarButton icon={Minus} label="Perkecil grafik" onClick={() => setChartZoom((zoom) => Math.max(0.75, +(zoom - 0.1).toFixed(2)))} />
                <span className="zoom-value">{Math.round(chartZoom * 100)}%</span>
                <ToolbarButton icon={Plus} label="Perbesar grafik" onClick={() => setChartZoom((zoom) => Math.min(1.5, +(zoom + 0.1).toFixed(2)))} />
                <ToolbarButton icon={Settings} label="Pengaturan grafik" onClick={() => setSettingsDialogOpen(true)} />
                <ToolbarButton icon={chartFullscreen ? Minimize2 : Expand} label={chartFullscreen ? "Kecilkan grafik" : "Perluas grafik"} active={chartFullscreen} onClick={() => setChartFullscreen((current) => !current)} />
              </div>
            </div>
            <div className="quote-strip">
              <span className="quote-side sell"><small>SELL</small><strong>{formatPrice(activeInstrument.bid, activeInstrument.digits)}</strong></span>
              <span className="quote-spread"><small>SPREAD</small><strong>{activeInstrument.spread}</strong></span>
              <span className="quote-side buy"><small>BUY</small><strong>{formatPrice(activeInstrument.ask, activeInstrument.digits)}</strong></span>
              <span className="chart-last-price"><span>LAST PRICE</span><strong>{formatPrice(activeInstrument.bid, activeInstrument.digits)}</strong><em className={activeInstrument.change >= 0 ? "positive-text" : "negative-text"}>{activeInstrument.change > 0 ? "+" : ""}{activeInstrument.change.toFixed(2)}%</em></span>
            </div>
            <div className="chart-canvas-wrap">
              <div className={`chart-canvas ${showCrosshair ? "crosshair-on" : ""} ${showGrid ? "grid-on" : "grid-off"}`}>
                <MarketChart live={market.candles} instrument={activeInstrument} mode={chartMode} showMovingAverage={showMovingAverage} showVolume={showVolume} showTrendLine={showTrendLine} zoom={chartZoom} />
                <div className="chart-floating-controls"><button type="button" aria-label="Tampilkan grid" className={showGrid ? "active" : ""} onClick={() => setShowGrid((current) => !current)}><Grid2X2 size={13} /></button><button type="button" aria-label="Tampilkan volume" className={showVolume ? "active" : ""} onClick={() => setShowVolume((current) => !current)}><Activity size={13} /></button><button type="button" aria-label="Auto scroll" className={autoScroll ? "active" : ""} onClick={() => setAutoScroll((current) => !current)}><ArrowDownRight size={13} /></button></div>
                <div className="chart-time-labels"><span>08:00</span><span>09:00</span><span>10:00</span><span>11:00</span><span>12:00</span><span>13:00</span><span>14:00</span></div>
              </div>
            </div>
            {showRsi && <div className="rsi-panel"><span>RSI (14)</span><svg viewBox="0 0 500 42" preserveAspectRatio="none" aria-label="RSI simulasi"><polyline points="0,23 28,21 53,24 78,15 104,18 128,14 154,22 180,17 204,20 232,12 260,16 285,14 308,22 334,19 358,24 383,17 410,19 438,11 464,16 500,14" /></svg><strong>62.4</strong></div>}
            <div className="chart-bottom-bar"><span><Crosshair size={12} /> {showCrosshair ? "Crosshair aktif" : "Bid price"} · {formatPrice(activeInstrument.bid, activeInstrument.digits)}</span><span><Clock3 size={12} /> 10:42:18 UTC</span><span className="auto-scroll-label"><span className={autoScroll ? "live-dot" : "muted-dot"} /> Auto scroll {autoScroll ? "aktif" : "nonaktif"}</span></div>
          </div>
          <TerminalWorkspace
            calendar={market.calendar}
            activeTab={activeTerminalTab}
            onTabChange={(tab) => setActiveTerminalTab(tab)}
            positions={positions}
            pendingOrders={pendingOrders}
            history={history}
            currentProfit={currentProfit}
            balance={balance}
            equity={equity}
            margin={margin}
            freeMargin={freeMargin}
            onClosePosition={closePosition}
            onActivateOrder={activatePendingOrder}
            onCancelOrder={(id) => { void transact("cancel", [arg.u64(BigInt(id))], "Pending order dibatalkan."); }}
            onReset={resetDemoSession}
          />
        </section>

        <aside className="order-panel" aria-label="Panel Order">
          <div className="panel-heading order-heading">
            <div><span className="eyebrow">EKSEKUSI</span><h2>Order Baru</h2></div>
            <button className="icon-button small-icon" type="button" aria-label="Opsi order" onClick={() => showMessage("Tiket order PipOrbit Demo.")}><Ellipsis size={17} /></button>
          </div>
          <div className="order-symbol-select"><div className="order-symbol-badge">{symbol.slice(0, 2)}</div><div><strong>{symbol}</strong><small>{activeInstrument.label}</small></div><button type="button" aria-label="Pilih simbol dari Market Watch" onClick={() => setMobileSection("watchlist")}><ChevronDown size={15} /></button></div>
          <div className="order-quote-pair"><div><small>BID</small><strong className="sell-color">{formatPrice(activeInstrument.bid, activeInstrument.digits)}</strong></div><div><small>ASK</small><strong className="buy-color">{formatPrice(activeInstrument.ask, activeInstrument.digits)}</strong></div><span>Spread {activeInstrument.spread}</span></div>
          <form className="order-form" onSubmit={placeTicketOrder}>
            <label className="field-label" htmlFor="order-type">Tipe order</label>
            <div className="select-wrap"><select id="order-type" value={orderType} onChange={(event) => setOrderType(event.currentTarget.value as "Market" | PendingOrderType)}><option value="Market">Market Execution</option>{pendingTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select><ChevronDown size={14} /></div>
            <div className="form-two-column">
              <label className="form-field"><span>Volume <small>lot</small></span><span className="number-input-wrap"><input aria-label="Volume order dalam lot" inputMode="decimal" type="number" min="0.01" step="0.01" value={orderVolume} onChange={(event) => setOrderVolume(event.currentTarget.value)} /><span className="stepper"><button type="button" aria-label="Kurangi volume order" onClick={() => setOrderVolume((value) => String(Math.max(0.01, Number(value || 0.01) - 0.01).toFixed(2)))}><Minus size={10} /></button><button type="button" aria-label="Tambah volume order" onClick={() => setOrderVolume((value) => String((Number(value || 0) + 0.01).toFixed(2)))}><Plus size={10} /></button></span></span></label>
              <label className="form-field"><span>Harga <small>{orderType === "Market" ? "market" : "limit"}</small></span><input aria-label="Harga order" type="number" step={activeInstrument.digits === 2 ? "0.01" : "0.00001"} value={orderPrice} onChange={(event) => setOrderPrice(event.currentTarget.value)} disabled={orderType === "Market"} /></label>
            </div>
            <div className="form-two-column risk-fields">
              <label className="form-field"><span>Stop Loss <small>opsional</small></span><input aria-label="Stop Loss" type="number" step={activeInstrument.digits === 2 ? "0.01" : "0.00001"} placeholder="0.00000" value={stopLoss} onChange={(event) => setStopLoss(event.currentTarget.value)} /></label>
              <label className="form-field"><span>Take Profit <small>opsional</small></span><input aria-label="Take Profit" type="number" step={activeInstrument.digits === 2 ? "0.01" : "0.00001"} placeholder="0.00000" value={takeProfit} onChange={(event) => setTakeProfit(event.currentTarget.value)} /></label>
            </div>
            <label className="field-label comment-label" htmlFor="order-comment">Komentar</label>
            <input id="order-comment" className="comment-input" placeholder="Tambahkan catatan (opsional)" />
            {orderType === "Market" && <div className="market-execution-note"><ShieldCheck size={14} /><span>Eksekusi market instan <strong>· demo</strong></span></div>}
            {orderType !== "Market" && <div className="pending-note"><Clock3 size={14} /><span>{orderType} akan disimpan sebagai pending order simulasi.</span></div>}
            <div className="order-buttons">
              {orderType === "Market" ? <>
                <button className="submit-sell" type="button" onClick={() => { setOrderSide("Sell"); executeOrder("Sell", "Market", orderVolume, orderPrice); }}><span>SELL</span><strong>{formatPrice(activeInstrument.bid, activeInstrument.digits)}</strong></button>
                <button className="submit-buy" type="button" onClick={() => { setOrderSide("Buy"); executeOrder("Buy", "Market", orderVolume, orderPrice); }}><span>BUY</span><strong>{formatPrice(activeInstrument.ask, activeInstrument.digits)}</strong></button>
              </> : <button className="submit-pending" type="submit"><span>Tempatkan {orderType}</span><ChevronRight size={16} /></button>}
            </div>
          </form>
          <div className="margin-estimate"><span>Margin terpakai (estimasi)</span><strong>{formatMoney(margin)}</strong></div>
          <div className="order-disclaimer"><ShieldCheck size={13} /><span>Testnet, leverage 1:10. Order tidak diteruskan ke broker.</span></div>
        </aside>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Navigasi terminal mobile">
        <MobileNavButton icon={LineChart} label="Grafik" active={mobileSection === "chart"} onClick={() => setMobileSection("chart")} />
        <MobileNavButton icon={List} label="Pasar" active={mobileSection === "watchlist"} onClick={() => setMobileSection("watchlist")} />
        <MobileNavButton icon={Plus} label="Order" active={mobileSection === "trade"} onClick={() => setMobileSection("trade")} />
        <MobileNavButton icon={Wallet} label="Posisi" active={mobileSection === "positions"} onClick={() => setMobileSection("positions")} />
      </nav>

      {accountDialogOpen && <WalletDialog address={address} account={account} onClose={() => setAccountDialogOpen(false)} onConnect={() => connectWallet().then(setAddress).catch((e: Error) => { setAccountDialogOpen(false); showMessage(e.message); })} onAction={(method, value) => void transact(method, [arg.addr(address), arg.i128(Math.round(value * 1e7))], "Transaksi berhasil.")} />}
      {settingsDialogOpen && <SettingsDialog darkMode={darkMode} onDarkModeChange={setDarkMode} showGrid={showGrid} onGridChange={setShowGrid} showVolume={showVolume} onVolumeChange={setShowVolume} showMovingAverage={showMovingAverage} onMovingAverageChange={setShowMovingAverage} showRsi={showRsi} onRsiChange={setShowRsi} oneClick={oneClick} onOneClickChange={setOneClick} onClose={() => setSettingsDialogOpen(false)} />}
      {watchlistDialogOpen && <WatchlistDialog symbols={watchlistSymbols} onChange={setWatchlistSymbols} onClose={() => setWatchlistDialogOpen(false)} />}
      {notice && <div className="toast-message" role="status"><ShieldCheck size={16} /><span>{notice}</span><button type="button" aria-label="Tutup pemberitahuan" onClick={() => setNotice("")}><X size={14} /></button></div>}
    </main>
  );
}

function ToolbarButton({ icon: Icon, label, active = false, onClick }: { icon: LucideIcon; label: string; active?: boolean; onClick: () => void }) {
  return <button className={`toolbar-icon ${active ? "is-active" : ""}`} type="button" aria-label={label} title={label} onClick={onClick}><Icon size={15} strokeWidth={1.8} /></button>;
}

function MobileNavButton({ icon: Icon, label, active, onClick }: { icon: LucideIcon; label: string; active: boolean; onClick: () => void }) {
  return <button className={`mobile-nav-item ${active ? "is-active" : ""}`} type="button" aria-label={label} aria-current={active ? "page" : undefined} onClick={onClick}><Icon size={18} /><span>{label}</span></button>;
}

function MarketChart({ live, instrument, mode, showMovingAverage, showVolume, showTrendLine, zoom }: { live: Candle[]; instrument: Instrument; mode: ChartMode; showMovingAverage: boolean; showVolume: boolean; showTrendLine: boolean; zoom: number }) {
  const high = Math.max(...live.map((c) => c.high));
  const low = Math.min(...live.map((c) => c.low));
  const midpoint = live.length ? (high + low) / 2 : (instrument.bid + instrument.ask) / 2;
  const range = live.length ? (high - low) / 1.8 || midpoint * 0.001 : midpoint * 0.00155;
  const candles = live.length ? live : Array.from({ length: 48 }, (_, index) => {
    const drift = ((index / 47) - 0.5) * 0.56;
    const wave = Math.sin(index * 1.27) * 0.16 + Math.cos(index * 0.43) * 0.11;
    const closeOffset = drift + wave;
    const openOffset = closeOffset + Math.sin(index * 2.08) * 0.12;
    const wick = 0.035 + Math.abs(Math.cos(index * 1.74)) * 0.07;
    return {
      open: midpoint + openOffset * range,
      close: midpoint + closeOffset * range,
      high: midpoint + (Math.max(openOffset, closeOffset) + wick) * range,
      low: midpoint + (Math.min(openOffset, closeOffset) - wick) * range,
      volume: 9 + Math.abs(Math.sin(index * 2.61)) * 37,
    };
  });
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
    <svg className="market-chart-svg" viewBox="0 0 760 420" preserveAspectRatio="none" role="img" aria-label={`${instrument.symbol} ${mode.toLowerCase()} grafik simulasi, rentang ${instrument.symbol === "XAUUSD" ? "2340" : "1.0800"} ke ${formatPrice(instrument.ask, instrument.digits)}`}>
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
      <text className="volume-label" x="630" y="363">SIMULATED FEED</text>
    </svg>
  );
}

function DepthOfMarket({ instrument }: { instrument: Instrument }) {
  return <div className="depth-book"><div className="depth-row ask-row"><span>{formatPrice(instrument.ask, instrument.digits)}</span><span>2.40</span><i style={{ width: "38%" }} /></div><div className="depth-row ask-row"><span>{formatPrice(instrument.ask - instrument.ask * 0.00004, instrument.digits)}</span><span>1.82</span><i style={{ width: "27%" }} /></div><div className="depth-mid"><span>SPREAD</span><strong>{instrument.spread}</strong></div><div className="depth-row bid-row"><span>{formatPrice(instrument.bid, instrument.digits)}</span><span>3.18</span><i style={{ width: "48%" }} /></div><div className="depth-row bid-row"><span>{formatPrice(instrument.bid - instrument.bid * 0.00004, instrument.digits)}</span><span>2.06</span><i style={{ width: "32%" }} /></div></div>;
}

function TerminalWorkspace({ calendar, activeTab, onTabChange, positions, pendingOrders, history, currentProfit, balance, equity, margin, freeMargin, onClosePosition, onActivateOrder, onCancelOrder, onReset }: { calendar: CalendarItem[]; activeTab: TerminalTab; onTabChange: (tab: TerminalTab) => void; positions: MockPosition[]; pendingOrders: MockPendingOrder[]; history: MockClosedTrade[]; currentProfit: number; balance: number; equity: number; margin: number; freeMargin: number; onClosePosition: (id: string) => void; onActivateOrder: (id: string) => void; onCancelOrder: (id: string) => void; onReset: () => void }) {
  return (
    <section className="terminal-panel" aria-label="Toolbox">
      <div className="terminal-tabs-row">
        <div className="terminal-tabs" role="tablist" aria-label="Panel terminal">
          {terminalTabs.map((tab) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-selected" : ""} onClick={() => onTabChange(tab)}>{tab === "Trade" ? `Trade ${positions.length + pendingOrders.length || ""}` : tab}{tab === "Trade" && <span className="terminal-tab-dot" />}</button>)}
        </div>
        <div className="terminal-panel-actions"><button className="icon-button small-icon" type="button" aria-label="Reset sesi demo" title="Reset sesi demo" onClick={onReset}><Activity size={14} /></button><button className="icon-button small-icon" type="button" aria-label="Menu Toolbox" title="Menu Toolbox" onClick={() => onTabChange("History")}><Ellipsis size={16} /></button></div>
      </div>
      <div className="terminal-content">
        {activeTab === "Trade" && <TradeTable positions={positions} pendingOrders={pendingOrders} onClosePosition={onClosePosition} onActivateOrder={onActivateOrder} onCancelOrder={onCancelOrder} />}
        {activeTab === "Exposure" && <ExposureTable positions={positions} currentProfit={currentProfit} />}
        {activeTab === "History" && <HistoryTable trades={history} />}
        {activeTab === "News" && <InfoPanel icon={Globe} title="Berita pasar" description="Feed berita ekonomi pada akun demo PipOrbit belum tersambung." action="Kalender ekonomi" />}
        {activeTab === "Mailbox" && <InfoPanel icon={FileText} title="Mailbox kosong" description="Pesan dan notifikasi broker akan muncul di sini saat integrasi diaktifkan." action="Mode simulasi aktif" />}
        {activeTab === "Calendar" && <div className="table-scroll"><table className="trade-table"><thead><tr><th>Waktu server</th><th>Mata uang</th><th>Agenda</th><th>Dampak</th></tr></thead><tbody>{calendar.length ? calendar.map((c, i) => <tr key={i}><td>{c.time}</td><td>{c.currency}</td><td>{c.name}</td><td>{c.high ? "Tinggi" : "Sedang"}</td></tr>) : <tr><td colSpan={4}>Belum ada data kalender dari MT5.</td></tr>}</tbody></table></div>}
      </div>
      <div className="account-summary-bar"><div><span>Balance</span><strong>{formatMoney(balance)}</strong></div><div><span>Equity</span><strong>{formatMoney(equity)}</strong></div><div><span>Margin</span><strong>{formatMoney(margin)}</strong></div><div><span>Free margin</span><strong>{formatMoney(freeMargin)}</strong></div><div className="summary-profit"><span>Profit</span><strong className={currentProfit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(currentProfit)}</strong></div><span className="currency-label">USD</span></div>
    </section>
  );
}

function TradeTable({ positions, pendingOrders, onClosePosition, onActivateOrder, onCancelOrder }: { positions: MockPosition[]; pendingOrders: MockPendingOrder[]; onClosePosition: (id: string) => void; onActivateOrder: (id: string) => void; onCancelOrder: (id: string) => void }) {
  return (
    <>
      <div className="table-scroll">
        <table className="trade-table position-table">
          <thead><tr><th>Simbol</th><th>Order</th><th>Waktu</th><th>Tipe</th><th>Volume</th><th>Harga</th><th>S / L</th><th>T / P</th><th>Harga kini</th><th>Profit</th><th></th></tr></thead>
          <tbody>
            {positions.map((position) => <tr key={position.id}><td><span className="table-symbol"><span className="table-symbol-dot" />{position.symbol}</span></td><td className="muted-cell">{position.id}</td><td>{position.createdAt}</td><td><span className={`side-pill ${position.side.toLowerCase()}`}>{position.side === "Buy" ? "buy" : "sell"}</span></td><td>{position.volume.toFixed(2)}</td><td>{formatPrice(position.entryPrice, position.symbol === "XAUUSD" ? 2 : 5)}</td><td className="muted-cell">{position.stopLoss ? formatPrice(position.stopLoss, 5) : "—"}</td><td className="muted-cell">{position.takeProfit ? formatPrice(position.takeProfit, 5) : "—"}</td><td>{formatPrice(position.entryPrice + (position.side === "Buy" ? 0.00096 : -0.0012), position.symbol === "XAUUSD" ? 2 : 5)}</td><td className={position.profit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(position.profit)}</td><td><button className="close-position-button" type="button" aria-label={`Tutup posisi ${position.id}`} onClick={() => onClosePosition(position.id)}><X size={13} /></button></td></tr>)}
            {pendingOrders.map((order) => <tr key={order.id}><td><span className="table-symbol"><span className="table-symbol-dot pending-dot" />{order.symbol}</span></td><td className="muted-cell">{order.id}</td><td>{order.createdAt}</td><td><span className={`side-pill ${order.side.toLowerCase()}`}>{order.orderType}</span></td><td>{order.volume.toFixed(2)}</td><td>{formatPrice(order.price, order.symbol === "XAUUSD" ? 2 : 5)}</td><td className="muted-cell">{order.stopLoss ? formatPrice(order.stopLoss, 5) : "—"}</td><td className="muted-cell">{order.takeProfit ? formatPrice(order.takeProfit, 5) : "—"}</td><td className="muted-cell">—</td><td className="muted-cell">Pending</td><td><span className="pending-actions"><button className="close-position-button activate-order-button" type="button" aria-label={`Aktifkan order ${order.id}`} title="Aktifkan simulasi" onClick={() => onActivateOrder(order.id)}><Play size={12} /></button><button className="close-position-button" type="button" aria-label={`Batalkan order ${order.id}`} onClick={() => onCancelOrder(order.id)}><X size={13} /></button></span></td></tr>)}
            {positions.length === 0 && pendingOrders.length === 0 && <tr><td className="empty-table" colSpan={11}>Belum ada posisi atau pending order pada sesi demo ini.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mobile-position-list" aria-label="Posisi terbuka dan pending order">
        <div className="mobile-position-heading"><strong>Posisi terbuka</strong><span>{positions.length} posisi · {pendingOrders.length} pending</span></div>
        {positions.map((position) => (
          <article className="mobile-position-card" key={`mobile-${position.id}`}>
            <div className="mobile-position-card-heading">
              <span className="mobile-position-instrument"><span className="table-symbol-dot" /><span><strong>{position.symbol}</strong><small>{position.id} · {position.createdAt}</small></span></span>
              <span className={`side-pill ${position.side.toLowerCase()}`}>{position.side === "Buy" ? "BUY" : "SELL"}</span>
            </div>
            <div className="mobile-position-metrics">
              <div><small>Volume</small><strong>{position.volume.toFixed(2)} lot</strong></div>
              <div><small>Harga masuk</small><strong>{formatPrice(position.entryPrice, position.symbol === "XAUUSD" ? 2 : 5)}</strong></div>
              <div><small>Profit</small><strong className={position.profit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(position.profit)}</strong></div>
            </div>
            <div className="mobile-position-risk"><span>S/L <strong>{position.stopLoss ? formatPrice(position.stopLoss, position.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span><span>T/P <strong>{position.takeProfit ? formatPrice(position.takeProfit, position.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span></div>
            <button className="mobile-position-close" type="button" aria-label={`Tutup posisi ${position.id}`} onClick={() => onClosePosition(position.id)}><X size={14} /> Tutup posisi</button>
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
              <div><small>Harga order</small><strong>{formatPrice(order.price, order.symbol === "XAUUSD" ? 2 : 5)}</strong></div>
              <div><small>Status</small><strong>Menunggu</strong></div>
            </div>
            <div className="mobile-position-risk"><span>S/L <strong>{order.stopLoss ? formatPrice(order.stopLoss, order.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span><span>T/P <strong>{order.takeProfit ? formatPrice(order.takeProfit, order.symbol === "XAUUSD" ? 2 : 5) : "—"}</strong></span></div>
            <div className="mobile-pending-actions"><button type="button" aria-label={`Aktifkan order ${order.id}`} onClick={() => onActivateOrder(order.id)}><Play size={13} /> Aktifkan</button><button type="button" aria-label={`Batalkan order ${order.id}`} onClick={() => onCancelOrder(order.id)}><X size={13} /> Batalkan</button></div>
          </article>
        ))}
        {positions.length === 0 && pendingOrders.length === 0 && <p className="mobile-position-empty">Belum ada posisi demo. Buat order dari tab Order untuk memulai.</p>}
      </div>
    </>
  );
}

function ExposureTable({ positions, currentProfit }: { positions: MockPosition[]; currentProfit: number }) {
  const buyVolume = positions.filter((position) => position.side === "Buy").reduce((sum, position) => sum + position.volume, 0);
  const sellVolume = positions.filter((position) => position.side === "Sell").reduce((sum, position) => sum + position.volume, 0);
  return <div className="exposure-view"><div className="exposure-head"><span>Instrumen</span><span>Buy (lot)</span><span>Sell (lot)</span><span>Net exposure</span><span>Profit</span></div>{positions.length === 0 ? <p className="empty-table">Belum ada exposure.</p> : <div className="exposure-row"><strong>Ringkasan posisi</strong><span>{buyVolume.toFixed(2)}</span><span>{sellVolume.toFixed(2)}</span><span>{(buyVolume - sellVolume).toFixed(2)} lot</span><strong className={currentProfit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(currentProfit)}</strong></div>}</div>;
}

function HistoryTable({ trades }: { trades: MockClosedTrade[] }) {
  return <div className="table-scroll"><table className="trade-table history-table"><thead><tr><th>Simbol</th><th>Waktu tutup</th><th>Tipe</th><th>Volume</th><th>Harga</th><th>Komisi</th><th>Profit</th></tr></thead><tbody>{trades.map((trade) => <tr key={`${trade.id}-${trade.closedAt}`}><td><span className="table-symbol"><span className="table-symbol-dot" />{trade.symbol}</span></td><td>{trade.closedAt}</td><td><span className={`side-pill ${trade.side.toLowerCase()}`}>{trade.side.toLowerCase()}</span></td><td>{trade.volume.toFixed(2)}</td><td>{formatPrice(trade.price, trade.symbol === "XAUUSD" ? 2 : 5)}</td><td>{formatMoney(trade.commission)}</td><td className={trade.profit >= 0 ? "positive-text" : "negative-text"}>{formatMoney(trade.profit)}</td></tr>)}{trades.length === 0 && <tr><td className="empty-table" colSpan={7}>Belum ada transaksi yang ditutup pada sesi demo ini.</td></tr>}</tbody></table></div>;
}

function InfoPanel({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action: string }) {
  return <div className="info-panel"><span className="info-panel-icon"><Icon size={17} /></span><div><strong>{title}</strong><p>{description}</p></div><span className="info-panel-action">{action}</span></div>;
}

function WalletDialog({ address, account, onClose, onConnect, onAction }: { address: string; account: [bigint, unknown[], unknown[], bigint, bigint, bigint]; onClose: () => void; onConnect: () => void; onAction: (method: string, value: number) => void }) {
  const [value, setValue] = useState("100");
  const [balance, , , shares, pool, total] = account;
  const actions = [["deposit", "Deposit margin"], ["withdraw", "Tarik margin"], ["add_liquidity", "Tambah likuiditas"], ["remove_liquidity", "Tarik share LP"]] as const;
  return <div className="modal-backdrop"><section className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="wallet-title">
    <div className="dialog-heading"><div><h2 id="wallet-title">Varial Wallet</h2></div><button type="button" className="icon-button" aria-label="Tutup" onClick={onClose}>×</button></div>
    {!address ? <button type="button" className="submit-pending" onClick={onConnect}>Hubungkan Varial</button> : <>
      <p>Saldo margin: {(Number(balance) / 1e7).toFixed(2)} XLM</p>
      <p>Pool LP: {(Number(pool) / 1e7).toFixed(2)} XLM. Share Anda: {(Number(shares) / 1e7).toFixed(2)} dari {(Number(total) / 1e7).toFixed(2)}</p>
      <label className="form-field"><span>Jumlah (XLM, atau jumlah share)</span><input type="number" min="0" value={value} onChange={(e) => setValue(e.currentTarget.value)} /></label>
      <div className="form-two-column">{actions.map(([method, label]) => <button key={method} type="button" className="submit-pending" onClick={() => onAction(method, Number(value))}>{label}</button>)}</div>
    </>}
  </section></div>;
}

function SettingsDialog({ darkMode, onDarkModeChange, showGrid, onGridChange, showVolume, onVolumeChange, showMovingAverage, onMovingAverageChange, showRsi, onRsiChange, oneClick, onOneClickChange, onClose }: { darkMode: boolean; onDarkModeChange: (value: boolean) => void; showGrid: boolean; onGridChange: (value: boolean) => void; showVolume: boolean; onVolumeChange: (value: boolean) => void; showMovingAverage: boolean; onMovingAverageChange: (value: boolean) => void; showRsi: boolean; onRsiChange: (value: boolean) => void; oneClick: boolean; onOneClickChange: (value: boolean) => void; onClose: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-dialog-title"><div className="dialog-heading"><div><span className="eyebrow">PREFERENSI LOKAL</span><h2 id="settings-dialog-title">Pengaturan terminal</h2></div><button type="button" className="icon-button" aria-label="Tutup dialog" onClick={onClose}><X size={17} /></button></div><div className="settings-section"><h3>Tema</h3><div className="theme-options" role="group" aria-label="Tema terminal"><button type="button" className={!darkMode ? "is-selected" : ""} aria-pressed={!darkMode} onClick={() => onDarkModeChange(false)}>Terang</button><button type="button" className={darkMode ? "is-selected" : ""} aria-pressed={darkMode} onClick={() => onDarkModeChange(true)}>Gelap</button></div></div><div className="settings-section"><h3>Tampilan grafik</h3><label className="setting-row">Tampilkan grid<input type="checkbox" checked={showGrid} onChange={(event) => onGridChange(event.currentTarget.checked)} /></label><label className="setting-row">Tampilkan volume<input type="checkbox" checked={showVolume} onChange={(event) => onVolumeChange(event.currentTarget.checked)} /></label><label className="setting-row">Moving Average<input type="checkbox" checked={showMovingAverage} onChange={(event) => onMovingAverageChange(event.currentTarget.checked)} /></label><label className="setting-row">RSI (14)<input type="checkbox" checked={showRsi} onChange={(event) => onRsiChange(event.currentTarget.checked)} /></label></div><div className="settings-section"><h3>Eksekusi demo</h3><label className="setting-row">One-click trading<input type="checkbox" checked={oneClick} onChange={(event) => onOneClickChange(event.currentTarget.checked)} /></label><div className="dialog-simulation-banner"><ShieldCheck size={16} /><span>Preferensi hanya berlaku di sesi browser ini. Harga dan order tetap simulasi.</span></div></div></section></div>;
}

function WatchlistDialog({ symbols, onChange, onClose }: { symbols: string[]; onChange: (symbols: string[]) => void; onClose: () => void }) {
  function toggleSymbol(symbol: string, selected: boolean) {
    onChange(selected ? [...new Set([...symbols, symbol])] : symbols.filter((item) => item !== symbol));
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="watchlist-dialog" role="dialog" aria-modal="true" aria-labelledby="watchlist-dialog-title"><div className="dialog-heading"><div><span className="eyebrow">INSTRUMEN DEMO</span><h2 id="watchlist-dialog-title">Kelola Market Watch</h2></div><button type="button" className="icon-button" aria-label="Tutup dialog" onClick={onClose}><X size={17} /></button></div><p className="watchlist-help">Pilih instrumen yang ingin ditampilkan di daftar pasar.</p><div className="watchlist-list">{fallbackInstruments.map((instrument) => <label className="watchlist-row" key={instrument.symbol}><span><strong>{instrument.symbol} · {instrument.category}</strong><small>{instrument.label}</small></span><input type="checkbox" aria-label={`Tampilkan ${instrument.symbol}`} checked={symbols.includes(instrument.symbol)} onChange={(event) => toggleSymbol(instrument.symbol, event.currentTarget.checked)} /></label>)}</div><div className="watchlist-actions"><button type="button" onClick={() => onChange([])}>Hapus semua</button><button type="button" onClick={() => onChange(fallbackInstruments.map((instrument) => instrument.symbol))}>Pulihkan semua</button><button type="button" onClick={onClose}>Selesai</button></div></section></div>;
}
