# PipOrbit
FX perpetual prototype on Stellar testnet. Margin and PnL in XLM (1 XLM counted as 1 USD of notional). Unaudited, no real funds.

`contracts/` Soroban contract, `backend/` price relayer + keeper + MT5 bridge, `frontend/` web app (Varial Wallet).

## Run
1. `bash deploy.sh` (Stellar CLI, Rust, wasm32v1-none). Put the printed CONTRACT_ID and RELAYER_SECRET in `backend/.env` (copy from `.env.example`).
2. `cd backend && npm install && npm start`. Set `SIMULATE=1` for replayed fake prices when the market is closed.
3. `cd frontend && cp .env.example .env`, set VITE_CONTRACT_ID, then `npm install --legacy-peer-deps && npm run dev`.
4. Configure the `CONTRACT_*` values in `backend/.env`; the relayer synchronizes these settings to the contract using its admin key. In Varial: switch to Testnet, fund with Friendbot. Add LP liquidity first, then deposit margin, then trade.

## Frontend market and wallet integration
The frontend requests quotes and candles through its same-origin `/api/market` server route; the browser does not call the backend container directly. Set `VITE_BACKEND_URL` when building the frontend (default `http://127.0.0.1:8787`). On this VPS, the running `piporbit-backend` listens on port `80` inside the `piporbit-mt5` Docker network and has no published host port (the image's declared `8787` port is overridden at runtime). `backend/market-proxy.conf` provides a restricted Nginx sidecar that forwards only GET `/market`; bind its host port to `127.0.0.1:8787` and do not expose it publicly. This avoids recreating the backend container.

Varial connects to Stellar Testnet and signs Soroban transactions locally. The frontend never sends a wallet secret to the backend. The wallet dialog separates trader margin deposit/withdrawal from LP deposit/share redemption. LP deposits have a 1 XLM minimum; the contract's default lock is one hour and withdrawals can be rejected while liquidity is reserved. The new contract starts with an empty LP pool; balances and shares in the previous contract are not migrated. The frontend enables on-chain order submission only for EURUSD, GBPUSD, USDCHF, and USDCAD, with a fresh MT5 quote, a configured contract ID, a connected Varial wallet, and sufficient trader balance and free pool liquidity. AUDUSD, NZDUSD, and USDJPY remain quote-only because the current Reflector Testnet feed does not provide their underlying assets. Replay/offline quotes and unsupported symbols cannot submit orders. Leverage is selectable from 1x through the contract-configured maximum (default 100x).

## MT5 on the production VPS (Docker)
The isolated Wine desktop is defined by `backend/mt5/Dockerfile` and `backend/mt5/container-entrypoint.sh`; it does not install Wine on the host. On this VPS, VNC is bound to `127.0.0.1:5901` only. Forward that port over SSH; the VNC password is stored outside the repository at `/root/.config/piporbit/mt5-vnc.pass`.

The MT5 and backend containers share a private Docker network; the backend listens on HTTP port 80 inside that network and has no published host port. In the MT5 terminal, open Tools > Options > Expert Advisors, enable WebRequest, and allow `http://piporbit-backend.test` (a Docker-only alias). If `PipOrbitBridge` is not listed, open Navigator (Ctrl+N) and refresh Expert Advisors. Attach it to a chart, enable Algo Trading for the EA, and confirm its active icon appears on the chart. The EA sends market data only and contains no broker-order calls.

On this VPS, the configured EA source is generated outside the repository at `/root/.config/piporbit/PipOrbitBridge.mq5`; its bridge token is kept in local runtime configuration. The tracked `backend/mt5/PipOrbitBridge.mq5` is a template with a placeholder token and localhost URL: do not compile it unchanged for this Docker deployment or commit runtime credentials.

## Limits
- The backend cross-checks EURUSD and GBPUSD directly and USDCHF/USDCAD using inverse CHF/CAD oracle prices against Reflector Pulse on Testnet before `set_prices`. The configured feed must report USD as its base and include EUR, GBP, CHF, and CAD. The MT5 midpoint is compared to the Reflector price after applying the on-chain decimals; stale, future, missing, or over-tolerance prices are rejected, leaving the last on-chain price unchanged. Other MT5 symbols are not relayed on-chain.
- The default oracle contract is `CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W`, listed as the Testnet forex Pulse feed in [Reflector's official Testnet config](https://orchestrator-testnet.reflector.network/config). It currently reports 14 decimals and a 300-second resolution.
- Defaults are 100 bps maximum deviation and 600 seconds maximum oracle age; override with `REFLECTOR_MAX_DEVIATION_BPS`, `REFLECTOR_MAX_AGE_SECONDS`, and `REFLECTOR_CONTRACT_ID`. The oracle cross-check is a backend relayer gate, not an on-chain proof; the relayer remains trusted and could bypass it.
- Contract defaults are 100x maximum leverage, 10% maintenance margin, 100% profit cap relative to margin, 10 bps application fee on positive realized profit after borrow cost, 5 bps/day borrow fee paid into the LP pool, a one-hour LP lock, 60 open orders, and 60-second price freshness. Override through `CONTRACT_MAX_PRICE_AGE_SECONDS`, `CONTRACT_MAX_LEVERAGE`, `CONTRACT_MAINTENANCE_MARGIN_BPS`, `CONTRACT_PROFIT_CAP_BPS`, `CONTRACT_LP_LOCK_SECONDS`, `CONTRACT_APP_FEE_BPS`, `CONTRACT_BORROW_FEE_BPS_PER_DAY`, and `CONTRACT_MAX_OPEN`. The relayer key must also be the contract admin to apply changed settings. LP share price ignores unrealized PnL.
- No stop-limit orders, no cross pairs, indices or crypto. News, mailbox, depth of market and RSI are still placeholders.
- MT5 is used as a demo quote source only; account credentials are not used to place broker orders.
- Check the MetaQuotes licence before redistributing its quotes.

## Production operation runbook

The production stack has four runtime layers:

1. **Frontend:** `piporbit-frontend.service` runs the built Nitro server from `frontend/.output/server/index.mjs` on `127.0.0.1:4180`.
2. **Nginx:** `app.piporbit.xyz` terminates TLS and proxies `/` to the frontend on loopback. The frontend's same-origin `/api/market` route proxies only market requests.
3. **Docker feed stack:** `piporbit-backend` runs the Node relayer/bridge backend on the private `piporbit-mt5` Docker network. `piporbit-market-proxy` exposes only the backend's `/market` endpoint on host loopback port `8787`.
4. **MT5 demo desktop:** `piporbit-mt5` runs Xvfb, fluxbox, VNC, and Wine. The MT5 terminal process is not started automatically by the container entrypoint; it must be started manually after a container/host reboot.

The three Docker containers use `restart: unless-stopped`, so Docker normally restarts them after a host reboot. Do not expose the backend or VNC directly to the public network.

### Start or restore the production stack

Run these commands from `/home/forex-xlm`:

```bash
sudo systemctl enable piporbit-frontend.service
sudo systemctl restart piporbit-frontend.service
sudo docker start piporbit-market-proxy piporbit-backend piporbit-mt5
```

The Docker containers should already exist. Recreating them can change runtime networking and runtime configuration, so only recreate them if the existing container is missing or the image/configuration was intentionally changed.

The MT5 container starts only its desktop services. Start the terminal process inside the existing container:

```bash
sudo docker exec piporbit-mt5 sh -lc \
  'WINEPREFIX=/home/mt5/.mt5 DISPLAY=:99 \
   wine "/home/mt5/.mt5/drive_c/Program Files/MetaTrader 5/terminal64.exe"'
```

Wait until the terminal authorizes the demo account and synchronizes symbols. The MT5 account is only a demo quote source; no broker order is sent.

The runtime EA source is outside the repository at `/root/.config/piporbit/PipOrbitBridge.mq5`. The compiled EA and runtime chart configuration are persisted in the `piporbit-mt5-home` Docker volume mounted at `/home/mt5/.mt5`. The EA:

- sends quotes, requested candles, and calendar data to `http://piporbit-backend.test/bridge`;
- never sends broker orders;
- uses the bridge token stored in local runtime configuration;
- must be attached to a chart with **Algo Trading** enabled.

After a clean MT5 startup, open MetaTrader 5 through VNC and verify:

1. the EA is present under **Navigator -> Expert Advisors -> PipOrbitBridge**;
2. `PipOrbitBridge` is attached to a chart;
3. the EA icon is active and **Algo Trading** is enabled;
4. Tools -> Options -> Expert Advisors permits WebRequest to `http://piporbit-backend.test`.

To open VNC through SSH:

```bash
ssh -L 5901:127.0.0.1:5901 <production-user>@<production-host>
```

Then connect a VNC client to `127.0.0.1:5901`. The VNC password is runtime data stored outside the repository at `/root/.config/piporbit/mt5-vnc.pass`.

### Data flow

The normal market-data path is:

```text
MT5 terminal + PipOrbitBridge EA
  -> POST /bridge on piporbit-backend.test (private Docker network)
  -> piporbit-backend stores latest quotes/candles/calendar
  -> piporbit-market-proxy forwards only GET /market on 127.0.0.1:8787
  -> frontend /api/market server route
  -> browser terminal
```

The frontend requests a symbol/timeframe from `/api/market`. The backend asks the bridge for candles using the requested symbol/timeframe. The EA reads MT5 candles and sends a response on its next timer cycle. A quote-only response can therefore be healthy while candles are temporarily empty if no candle request has reached the EA yet.

### Health checks

Run these checks after start/restart:

```bash
# Process/container/system status
sudo systemctl is-active piporbit-frontend.service
sudo docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'

# Local frontend
curl -fsS -o /dev/null -w 'frontend %{http_code}\n' http://127.0.0.1:4180/

# Public frontend
curl -fsS -o /dev/null -w 'public frontend %{http_code}\n' \
  https://app.piporbit.xyz/

# Direct market proxy
curl -fsS 'http://127.0.0.1:8787/market?symbol=EURUSD&tf=M5'

# Public market API
curl -fsS 'https://app.piporbit.xyz/api/market?symbol=EURUSD&tf=M5'
```

A healthy response should show `source: "mt5"`, non-empty `quotes`, and candle data for the requested timeframe. A response with quotes but no candles usually means the frontend/backend candle request has not yet been received by the EA or the EA is not attached/enabled.

Useful diagnostics:

```bash
# Service logs
sudo journalctl -u piporbit-frontend.service -n 100 --no-pager

# Container logs
sudo docker logs --tail 100 piporbit-backend
sudo docker logs --tail 100 piporbit-market-proxy
sudo docker logs --tail 100 piporbit-mt5

# MT5 processes
sudo docker exec piporbit-mt5 sh -lc \
  'ps -eo pid,comm,args 2>/dev/null | grep -E "terminal64|terminal.exe" | grep -v grep'

# MT5 terminal log (UTF-16 is converted for terminal display)
sudo sh -lc \
  'tail -n 100 "/var/lib/docker/volumes/piporbit-mt5-home/_data/drive_c/Program Files/MetaTrader 5/logs/20261230.log" \
   | iconv -f UTF-16 -t UTF-8'
```

For a VPS restart, use this order:

1. wait for Docker and Nginx;
2. verify/restart the Docker containers;
3. start the MT5 terminal process;
4. verify EA attachment and Algo Trading;
5. restart or verify `piporbit-frontend.service`;
6. check the public frontend and `/api/market`.

Do not run `docker restart piporbit-mt5` merely to restore quotes: its entrypoint restarts only the Xvfb/VNC desktop. The terminal process must also be started again. Also do not expose or republish port `5901`, because VNC is intentionally bound to host loopback only.
