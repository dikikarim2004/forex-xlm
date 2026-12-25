import http from "node:http";
import { rpc, Contract, Keypair, TransactionBuilder, Networks, nativeToScVal, scValToNative, xdr, BASE_FEE } from "@stellar/stellar-sdk";

const { PORT = 8787, BRIDGE_TOKEN, CONTRACT_ID, RELAYER_SECRET, SIMULATE } = process.env;
const state = { quotes: {}, candles: {}, calendar: [], source: SIMULATE === "1" ? "replay" : "mt5" };
const wanted = new Map(); // "EURUSD,H1" -> last requested

if (SIMULATE === "1") {
  const base = { EURUSD: 1.0842, GBPUSD: 1.2715, AUDUSD: 0.6658, NZDUSD: 0.6136, USDJPY: 157.32, USDCHF: 0.8954, USDCAD: 1.3741, XAUUSD: 2336.4, XAGUSD: 29.48 };
  setInterval(() => {
    for (const [s, p] of Object.entries(base)) {
      const bid = (base[s] = p * (1 + (Math.random() - 0.5) * 0.0002));
      state.quotes[s] = { symbol: s, bid, ask: bid * 1.00008, digits: bid > 100 ? 2 : 5, category: s.startsWith("X") ? "Metals" : "Forex", change: 0, at: Date.now() };
    }
  }, 2000);
}

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type, "access-control-allow-origin": "*" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
};

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "GET" && url.pathname === "/market") {
    const key = `${url.searchParams.get("symbol")},${url.searchParams.get("tf")}`;
    if (/^[A-Z]{6},(M1|M5|M15|M30|H1|H4|D1|W1|MN)$/.test(key) && wanted.size < 40) wanted.set(key, Date.now());
    return send(res, 200, { source: state.source, quotes: Object.values(state.quotes), candles: state.candles[key] ?? [], calendar: state.calendar });
  }
  if (req.method === "POST" && url.pathname === "/bridge" && SIMULATE !== "1") {
    if (!BRIDGE_TOKEN || req.headers["x-bridge-token"] !== BRIDGE_TOKEN) return send(res, 401, {});
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 2e6) req.destroy(); });
    req.on("end", () => {
      try {
        const d = JSON.parse(body.replace(/\0+$/, ""));
        for (const q of d.quotes ?? []) state.quotes[q.symbol] = { ...q, at: Date.now() - q.age * 1000 };
        for (const c of d.candles ?? []) state.candles[c.key] = c.bars;
        if (d.calendar?.length) state.calendar = d.calendar;
        for (const [k, t] of wanted) if (Date.now() - t > 60000) wanted.delete(k);
        send(res, 200, [...wanted.keys()].join(";"), "text/plain");
      } catch { send(res, 400, {}); }
    });
    return;
  }
  send(res, 404, {});
}).listen(PORT, () => console.log(`PipOrbit backend :${PORT} (${state.source})`));

// Relayer + keeper: one sequential loop for all traders.
if (CONTRACT_ID && RELAYER_SECRET) {
  const server = new rpc.Server("https://soroban-testnet.stellar.org");
  const key = Keypair.fromSecret(RELAYER_SECRET);
  const contract = new Contract(CONTRACT_ID);
  const build = async (method, args) =>
    new TransactionBuilder(await server.getAccount(key.publicKey()), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(contract.call(method, ...args)).setTimeout(30).build();
  const read = async (method, args = []) => {
    const sim = await server.simulateTransaction(await build(method, args));
    if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
    return scValToNative(sim.result.retval);
  };
  const submit = async (method, args) => {
    const tx = await server.prepareTransaction(await build(method, args));
    tx.sign(key);
    const sent = await server.sendTransaction(tx);
    if (sent.status !== "PENDING") throw new Error(`${method}: ${sent.status}`);
    const done = await server.pollTransaction(sent.hash, { attempts: 20 });
    if (done.status !== "SUCCESS") throw new Error(`${method}: ${done.status} ${sent.hash}`);
  };
  const scaled = (n) => nativeToScVal(BigInt(Math.round(n * 1e8)), { type: "i128" });
  const tick = async () => {
    try {
      // Never publish stale quotes (closed market).
      const fresh = Object.values(state.quotes).filter((q) => Date.now() - q.at < 30000);
      if (fresh.length) {
        await submit("set_prices", [xdr.ScVal.scvVec(fresh.map((q) =>
          xdr.ScVal.scvVec([nativeToScVal(q.symbol, { type: "symbol" }), scaled(q.bid), scaled(q.ask)])))]);
        for (const id of await read("open_ids")) {
          const arg = [nativeToScVal(id, { type: "u64" })];
          try { if (await read("poke", arg)) await submit("poke", arg); } catch (e) { console.error("poke", id, e.message); }
        }
      }
    } catch (e) { console.error(e.message); }
    setTimeout(tick, 5000);
  };
  tick();
}
