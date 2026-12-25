#!/usr/bin/env bash
# Needs: stellar CLI and Rust with the wasm32v1-none target. Testnet only.
set -euo pipefail
cd "$(dirname "$0")/contracts"
stellar keys generate piporbit --network testnet --fund 2>/dev/null || true
stellar contract build
XLM=$(stellar contract id asset --asset native --network testnet)
ADMIN=$(stellar keys address piporbit)
ID=$(stellar contract deploy --wasm target/wasm32v1-none/release/piporbit.wasm --source piporbit --network testnet -- --admin "$ADMIN" --token "$XLM" --relayer "$ADMIN")
call() { stellar contract invoke --id "$ID" --source piporbit --network testnet -- "$@"; }
for s in EURUSD GBPUSD AUDUSD NZDUSD; do call set_market --symbol $s --contract_size 100000 --quote_usd true; done
for s in USDJPY USDCHF USDCAD; do call set_market --symbol $s --contract_size 100000 --quote_usd false; done
call set_market --symbol XAUUSD --contract_size 100 --quote_usd true
call set_market --symbol XAGUSD --contract_size 5000 --quote_usd true
echo "CONTRACT_ID=$ID"
echo "RELAYER_SECRET: run 'stellar keys secret piporbit' and put it in backend/.env"
