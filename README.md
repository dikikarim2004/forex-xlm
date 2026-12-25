# PipOrbit
FX perpetual prototype on Stellar testnet. Margin and PnL in XLM (1 XLM counted as 1 USD of notional). Unaudited, no real funds.

`contracts/` Soroban contract, `backend/` price relayer + keeper + MT5 bridge, `frontend/` web app (Varial Wallet).

## Run
1. `./deploy.sh` (Stellar CLI, Rust, wasm32v1-none). Put the printed CONTRACT_ID and RELAYER_SECRET in `backend/.env` (copy from `.env.example`).
2. `cd backend && npm install && npm start`. Set `SIMULATE=1` for replayed fake prices when the market is closed.
3. `cd frontend && cp .env.example .env`, set VITE_CONTRACT_ID, then `npm install --legacy-peer-deps && npm run dev`.
4. In Varial: switch to Testnet, fund with Friendbot. Add LP liquidity first, then deposit margin, then trade.

## MT5 on Ubuntu (Wine)
1. Install MT5 under Wine (MetaQuotes Linux installer).
2. Copy `backend/mt5/PipOrbitBridge.mq5` to `MQL5/Experts/`, set the Token input default to your BRIDGE_TOKEN, compile in MetaEditor.
3. Tools > Options > Expert Advisors: allow WebRequest for `http://127.0.0.1:8787`.
4. `wine terminal64.exe /config:start.ini` (copy `backend/mt5/start.ini` next to the terminal).

## Limits
- One trusted relayer sets prices; no Reflector cross-check yet. No borrow/swap fee. Max 60 open orders; leverage fixed at 10x in the UI.
- Profit is capped at 100% of margin. LP share price ignores unrealised PnL (1 hour lock only).
- No stop-limit orders, no cross pairs, indices or crypto. News, mailbox, depth of market and RSI are still placeholders.
- The MT5 password is a shared demo master password: anyone with the repo can use or change that account.
- Check the MetaQuotes licence before redistributing its quotes.
