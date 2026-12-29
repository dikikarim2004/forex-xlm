import http from "node:http";
import { rpc, Contract, Keypair, TransactionBuilder, Networks, nativeToScVal, scValToNative, xdr, BASE_FEE } from "@stellar/stellar-sdk";
import { PulseClient } from "@reflector/contract-client";
import {
  REFLECTOR_FX_ASSETS,
  validateReflectorMetadata,
  validateReflectorPrice,
} from "./reflector-price.mjs";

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
  function positiveIntegerEnv(name, fallback, max) {
    const raw = process.env[name];
    if (raw === undefined) return fallback;
    if (!/^\d+$/.test(raw)) throw new Error(`${name} must be a positive integer`);
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 1 || value > max) {
      throw new Error(`${name} must be between 1 and ${max}`);
    }
    return value;
  }
  const maxDeviationBps = positiveIntegerEnv("REFLECTOR_MAX_DEVIATION_BPS", 100, 10_000);
  const maxAgeSeconds = positiveIntegerEnv("REFLECTOR_MAX_AGE_SECONDS", 600, 86_400);
  function boundedIntegerEnv(name, fallback, min, max) {
    const raw = process.env[name];
    if (raw === undefined) return fallback;
    if (!/^\d+$/.test(raw)) throw new Error(`${name} must be an integer`);
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new Error(`${name} must be between ${min} and ${max}`);
    }
    return value;
  }
  const contractConfig = {
    maxPriceAgeSeconds: boundedIntegerEnv("CONTRACT_MAX_PRICE_AGE_SECONDS", 60, 1, 600),
    maxLeverage: boundedIntegerEnv("CONTRACT_MAX_LEVERAGE", 100, 1, 100),
    maintenanceMarginBps: boundedIntegerEnv("CONTRACT_MAINTENANCE_MARGIN_BPS", 1000, 1, 10_000),
    profitCapBps: boundedIntegerEnv("CONTRACT_PROFIT_CAP_BPS", 10_000, 1, 10_000),
    lpLockSeconds: boundedIntegerEnv("CONTRACT_LP_LOCK_SECONDS", 3600, 0, 31_536_000),
    feeBps: boundedIntegerEnv("CONTRACT_APP_FEE_BPS", 10, 0, 10_000),
    borrowFeeBpsPerDay: boundedIntegerEnv("CONTRACT_BORROW_FEE_BPS_PER_DAY", 5, 0, 10_000),
    maxOpen: boundedIntegerEnv("CONTRACT_MAX_OPEN", 60, 1, 500),
  };
  const reflector = new PulseClient({
    publicKey: key.publicKey(),
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
    contractId: process.env.REFLECTOR_CONTRACT_ID ??
      "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W",
    noRestore: true,
  });
  let reflectorMetadata;
  let lastTickError;
  let contractConfigSynced = false;
  const reportedDecisions = new Map();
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
  const syncContractConfig = async () => {
    const expected = [
      BigInt(contractConfig.maxPriceAgeSeconds),
      BigInt(contractConfig.maxLeverage),
      BigInt(contractConfig.maintenanceMarginBps),
      BigInt(contractConfig.profitCapBps),
      BigInt(contractConfig.lpLockSeconds),
      BigInt(contractConfig.feeBps),
      BigInt(contractConfig.borrowFeeBpsPerDay),
      BigInt(contractConfig.maxOpen),
    ];
    const current = await read("get_config");
    if (!Array.isArray(current) || current.length !== expected.length) {
      throw new Error("Contract returned invalid config");
    }
    if (current.every((value, index) => BigInt(value) === expected[index])) return;
    await submit("set_config", [
      nativeToScVal(expected[0], { type: "u64" }),
      ...expected.slice(1, 4).map((value) => nativeToScVal(value, { type: "i128" })),
      nativeToScVal(expected[4], { type: "u64" }),
      nativeToScVal(expected[5], { type: "i128" }),
      nativeToScVal(expected[6], { type: "i128" }),
      nativeToScVal(expected[7], { type: "u32" }),
    ]);
    console.log("Contract risk and fee config synchronized from backend environment");
  };
  const scaled = (n) => nativeToScVal(BigInt(Math.round(n * 1e8)), { type: "i128" });
  const readReflectorMetadata = async () => {
    const [base, assets, decimals, resolution] = await Promise.all([
      reflector.base(),
      reflector.assets(),
      reflector.decimals(),
      reflector.resolution(),
    ]);
    return validateReflectorMetadata(
      { base, assets, decimals, resolution },
      maxAgeSeconds,
    );
  };
  const reportDecision = (symbol, decision) => {
    const status = decision.accepted ? "accepted" : decision.reason;
    if (reportedDecisions.get(symbol) === status) return;
    reportedDecisions.set(symbol, status);
    if (decision.accepted) console.log(`Reflector cross-check passed: ${symbol}`);
    else console.error(`Reflector rejected ${symbol}: ${decision.reason}`);
  };
  const tick = async () => {
    try {
      if (!contractConfigSynced) {
        await syncContractConfig();
        contractConfigSynced = true;
      }
      if (!reflectorMetadata) {
        reflectorMetadata = await readReflectorMetadata();
        console.log(`Reflector Testnet feed verified (resolution ${reflectorMetadata.resolution}s)`);
      }
      const fresh = Object.values(state.quotes).filter((q) =>
        Date.now() - q.at < 30000 && Object.hasOwn(REFLECTOR_FX_ASSETS, q.symbol));
      const checked = await Promise.all(fresh.map(async (quote) => {
        const { asset, inverse } = REFLECTOR_FX_ASSETS[quote.symbol];
        try {
          const price = await reflector.lastPrice(asset);
          const decision = validateReflectorPrice(quote, price, {
            decimals: reflectorMetadata.decimals,
            maxAgeSeconds,
            maxDeviationBps,
            inverse,
          });
          reportDecision(quote.symbol, decision);
          return decision.accepted ? quote : null;
        } catch (e) {
          const decision = { accepted: false, reason: `Reflector read failed: ${e.message}` };
          reportDecision(quote.symbol, decision);
          return null;
        }
      }));
      const accepted = checked.filter(Boolean);
      if (accepted.length) {
        await submit("set_prices", [xdr.ScVal.scvVec(accepted.map((q) =>
          xdr.ScVal.scvVec([nativeToScVal(q.symbol, { type: "symbol" }), scaled(q.bid), scaled(q.ask)])))]);
        for (const id of await read("open_ids")) {
          const arg = [nativeToScVal(id, { type: "u64" })];
          try { if (await read("poke", arg)) await submit("poke", arg); } catch (e) { console.error("poke", id, e.message); }
        }
      }
      lastTickError = undefined;
    } catch (e) {
      if (lastTickError !== e.message) console.error(e.message);
      lastTickError = e.message;
    }
    setTimeout(tick, 5000);
  };
  tick();
}
