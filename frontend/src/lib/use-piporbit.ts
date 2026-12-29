import { useCallback, useEffect, useRef, useState } from "react";
import { arg, read, CONTRACT_ID } from "./stellar";

export type Quote = {
  symbol: string;
  bid: number;
  ask: number;
  digits: number;
  category: string;
  change: number;
  at?: number;
};
export type Candle = { open: number; high: number; low: number; close: number; volume: number };
export type CalendarItem = { time: string; currency: string; name: string; high: boolean };
type Market = { source: string; quotes: Quote[]; candles: Candle[]; calendar: CalendarItem[] };
export type ChainPosition = {
  id: bigint;
  symbol: string;
  long: boolean;
  lots: bigint;
  margin: bigint;
  notional: bigint;
  entry: bigint;
  trigger: bigint;
  above: boolean;
  sl: bigint;
  tp: bigint;
  filled: boolean;
  closing: boolean;
  ts: bigint;
};
export type ChainClosed = {
  id: bigint;
  symbol: string;
  long: boolean;
  lots: bigint;
  exit: bigint;
  pnl: bigint;
  ts: bigint;
};
export type AccountState = [bigint, ChainPosition[], ChainClosed[], bigint, bigint, bigint];
export type MarketSnapshot = {
  pool: bigint;
  reserved: bigint;
  shares: bigint;
  longNotional: bigint;
  shortNotional: bigint;
};

const emptyAccount: AccountState = [0n, [], [], 0n, 0n, 0n];

export function usePipOrbit(symbol: string, timeframe: string, address: string) {
  const [market, setMarket] = useState<Market>({
    source: "offline",
    quotes: [],
    candles: [],
    calendar: [],
  });
  const [marketError, setMarketError] = useState<string>();
  const [account, setAccount] = useState<AccountState>(emptyAccount);
  const [accountError, setAccountError] = useState<string>();
  const [accountLoading, setAccountLoading] = useState(false);
  const [loadedAccountAddress, setLoadedAccountAddress] = useState("");
  const accountRequestId = useRef(0);
  const [marketSnapshot, setMarketSnapshot] = useState<MarketSnapshot | null>(null);
  const [marketSnapshotError, setMarketSnapshotError] = useState<string>();
  const [maxLeverage, setMaxLeverage] = useState<number | null>(null);
  const [lpLockSeconds, setLpLockSeconds] = useState<number | null>(null);
  const [appFeeBps, setAppFeeBps] = useState<number | null>(null);
  const [borrowFeeBpsPerDay, setBorrowFeeBpsPerDay] = useState<number | null>(null);

  useEffect(() => {
    let loading = false;
    let active = true;
    setMarket({ source: "offline", quotes: [], candles: [], calendar: [] });
    setMarketError(undefined);
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch(`/api/market?symbol=${symbol}&tf=${timeframe}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error(`Market API returned ${response.status}`);
        const nextMarket = (await response.json()) as Market;
        if (!Array.isArray(nextMarket.quotes) || !Array.isArray(nextMarket.candles)) {
          throw new Error("Market API returned an invalid response");
        }
        if (active) {
          setMarket(nextMarket);
          setMarketError(undefined);
        }
      } catch (error) {
        if (active) {
          setMarket((current) => ({ ...current, source: "offline" }));
          setMarketError(error instanceof Error ? error.message : "Market API unavailable");
        }
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [symbol, timeframe]);

  useEffect(() => {
    let active = true;
    let loading = false;
    const load = async () => {
      if (loading) return;
      if (!CONTRACT_ID) {
        setMarketSnapshot(null);
        setMaxLeverage(null);
        setLpLockSeconds(null);
        setAppFeeBps(null);
        setBorrowFeeBpsPerDay(null);
        setMarketSnapshotError("The contract is not configured.");
        return;
      }
      loading = true;
      try {
        const [snapshot, config] = await Promise.all([
          read("market_snapshot", [arg.sym(symbol)]),
          read("get_config", []),
        ]);
        if (
          !Array.isArray(snapshot) ||
          snapshot.length !== 5 ||
          !snapshot.every((value) => typeof value === "bigint") ||
          !Array.isArray(config) ||
          config.length !== 8 ||
          typeof config[1] !== "bigint" ||
          config[1] < 1n ||
          config[1] > 100n ||
          typeof config[4] !== "bigint" ||
          config[4] > 31_536_000n ||
          typeof config[5] !== "bigint" ||
          config[5] < 0n ||
          config[5] > 10_000n ||
          typeof config[6] !== "bigint" ||
          config[6] < 0n ||
          config[6] > 10_000n
        ) {
          throw new Error("The contract returned an invalid market snapshot or configuration.");
        }
        if (active) {
          setMarketSnapshot({
            pool: snapshot[0]!,
            reserved: snapshot[1]!,
            shares: snapshot[2]!,
            longNotional: snapshot[3]!,
            shortNotional: snapshot[4]!,
          });
          setMaxLeverage(Number(config[1]));
          setLpLockSeconds(Number(config[4]));
          setAppFeeBps(Number(config[5]));
          setBorrowFeeBpsPerDay(Number(config[6]));
          setMarketSnapshotError(undefined);
        }
      } catch (error) {
        if (active) {
          setMarketSnapshot(null);
          setMaxLeverage(null);
          setLpLockSeconds(null);
          setAppFeeBps(null);
          setBorrowFeeBpsPerDay(null);
          setMarketSnapshotError(
            error instanceof Error ? error.message : "Market snapshot is unavailable.",
          );
        }
      } finally {
        loading = false;
      }
    };
    setMarketSnapshot(null);
    setMaxLeverage(null);
    setLpLockSeconds(null);
    setAppFeeBps(null);
    setBorrowFeeBpsPerDay(null);
    setMarketSnapshotError(undefined);
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [symbol]);

  const refresh = useCallback(async () => {
    const requestId = ++accountRequestId.current;
    if (!address || !CONTRACT_ID) {
      setAccount(emptyAccount);
      setAccountError(undefined);
      setAccountLoading(false);
      setLoadedAccountAddress("");
      return;
    }
    setAccountLoading(true);
    try {
      const result = await read("account", [arg.addr(address)]);
      if (
        !Array.isArray(result) ||
        result.length !== 6 ||
        typeof result[0] !== "bigint" ||
        !Array.isArray(result[1]) ||
        !Array.isArray(result[2]) ||
        typeof result[3] !== "bigint" ||
        typeof result[4] !== "bigint" ||
        typeof result[5] !== "bigint"
      ) {
        throw new Error("The contract returned invalid account data.");
      }
      if (requestId !== accountRequestId.current) return;
      setAccount(result as AccountState);
      setAccountError(undefined);
      setLoadedAccountAddress(address);
    } catch (error) {
      if (requestId !== accountRequestId.current) return;
      setAccount(emptyAccount);
      setAccountError(error instanceof Error ? error.message : "Could not load account data.");
      setLoadedAccountAddress("");
    } finally {
      if (requestId === accountRequestId.current) setAccountLoading(false);
    }
  }, [address]);

  useEffect(() => {
    setAccount(emptyAccount);
    setAccountError(undefined);
    setLoadedAccountAddress("");
    void refresh();
    if (!address) return;
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => {
      window.clearInterval(timer);
      accountRequestId.current += 1;
    };
  }, [address, refresh]);

  return {
    market,
    marketError,
    marketSnapshot,
    marketSnapshotError,
    maxLeverage,
    lpLockSeconds,
    appFeeBps,
    borrowFeeBpsPerDay,
    account,
    accountError,
    accountLoading,
    accountReady: Boolean(address && CONTRACT_ID && loadedAccountAddress === address),
    refresh,
  };
}
