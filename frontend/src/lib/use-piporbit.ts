import { useCallback, useEffect, useState } from "react";
import { arg, read, CONTRACT_ID } from "./stellar";

const BACKEND = (import.meta.env['VITE_BACKEND_URL'] as string) || "http://localhost:8787";
export type Quote = { symbol: string; bid: number; ask: number; digits: number; category: string; change: number };
export type Candle = { open: number; high: number; low: number; close: number; volume: number };
export type CalendarItem = { time: string; currency: string; name: string; high: boolean };
type Market = { source: string; quotes: Quote[]; candles: Candle[]; calendar: CalendarItem[] };
export type ChainPosition = { id: bigint; symbol: string; long: boolean; lots: bigint; margin: bigint; notional: bigint; entry: bigint; trigger: bigint; above: boolean; sl: bigint; tp: bigint; filled: boolean; closing: boolean; ts: bigint };
export type ChainClosed = { id: bigint; symbol: string; long: boolean; lots: bigint; exit: bigint; pnl: bigint; ts: bigint };
type Account = [bigint, ChainPosition[], ChainClosed[], bigint, bigint, bigint];

export function usePipOrbit(symbol: string, timeframe: string, address: string) {
  const [market, setMarket] = useState<Market>({ source: "offline", quotes: [], candles: [], calendar: [] });
  const [account, setAccount] = useState<Account>([0n, [], [], 0n, 0n, 0n]);

  useEffect(() => {
    const load = () => fetch(`${BACKEND}/market?symbol=${symbol}&tf=${timeframe}`)
      .then((r) => r.json()).then(setMarket)
      .catch(() => setMarket((m) => ({ ...m, source: "offline" })));
    load();
    const t = window.setInterval(load, 2000);
    return () => window.clearInterval(t);
  }, [symbol, timeframe]);

  const refresh = useCallback(() => {
    if (address && CONTRACT_ID) read("account", [arg.addr(address)]).then(setAccount).catch(console.error);
  }, [address]);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 5000);
    return () => window.clearInterval(t);
  }, [refresh]);

  return { market, account, refresh };
}
