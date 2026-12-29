import { useState } from "react";
import { LockKeyhole, ShieldCheck, Wallet, X } from "lucide-react";
import type { AccountState } from "@/lib/use-piporbit";
import { MIN_LP_DEPOSIT, parseXlmAmount, STROOPS_PER_XLM } from "@/lib/wallet-amount";

type WalletAction = "deposit" | "withdraw" | "add_liquidity" | "remove_liquidity";
type WalletRole = "trader" | "lp";
type Operation = "deposit" | "withdraw";

type WalletDialogProps = {
  address: string;
  account: AccountState;
  accountError: string | undefined;
  accountLoading: boolean;
  contractReady: boolean;
  lpLockSeconds?: number;
  onClose: () => void;
  onConnect: () => Promise<string>;
  onDisconnect: () => void;
  onAction: (
    method: WalletAction,
    amount: bigint,
    onProgress: (status: string, isError?: boolean) => void,
  ) => Promise<boolean>;
};

function formatAmount(value: bigint, fractionDigits = 4) {
  const whole = (value / STROOPS_PER_XLM).toLocaleString("en-US");
  const fraction = (value % STROOPS_PER_XLM)
    .toString()
    .padStart(7, "0")
    .slice(0, fractionDigits)
    .replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction.padEnd(2, "0")}` : ".00"}`;
}

function amountInput(value: bigint) {
  const whole = value / STROOPS_PER_XLM;
  const fraction = (value % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function formatLockDuration(seconds: number) {
  const format = (value: number, unit: string) => `${value} ${unit}${value === 1 ? "" : "s"}`;
  if (seconds === 0) return format(0, "second");
  if (seconds % 86_400 === 0) return format(seconds / 86_400, "day");
  if (seconds % 3_600 === 0) return format(seconds / 3_600, "hour");
  if (seconds % 60 === 0) return format(seconds / 60, "minute");
  return format(seconds, "second");
}

export function WalletDialog({
  address,
  account,
  accountError,
  accountLoading,
  contractReady,
  lpLockSeconds = 3600,
  onClose,
  onConnect,
  onDisconnect,
  onAction,
}: WalletDialogProps) {
  const [role, setRole] = useState<WalletRole>("trader");
  const [operation, setOperation] = useState<Operation>("deposit");
  const [amount, setAmount] = useState("10");
  const [busy, setBusy] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [actionFeedback, setActionFeedback] = useState<{ status: string; isError: boolean } | null>(
    null,
  );
  const [marginBalance, positions, , lpShares, pool, totalShares] = account;
  const reservedMargin = positions.reduce((sum, position) => sum + position.margin, 0n);
  const estimatedLpValue = totalShares > 0n ? (lpShares * pool) / totalShares : 0n;
  const parsedAmount = parseXlmAmount(amount);
  const isLpDeposit = role === "lp" && operation === "deposit";
  const isLpWithdraw = role === "lp" && operation === "withdraw";
  const maxAmount = role === "trader" ? marginBalance : lpShares;
  const selectedMethod: WalletAction =
    role === "trader" ? operation : operation === "deposit" ? "add_liquidity" : "remove_liquidity";
  const minimumAmount = isLpDeposit ? MIN_LP_DEPOSIT : 1n;
  const amountTooLarge =
    operation === "withdraw" && parsedAmount !== null && parsedAmount > maxAmount;
  const amountIsValid = parsedAmount !== null && parsedAmount >= minimumAmount && !amountTooLarge;

  async function connect() {
    setConnectError("");
    setBusy(true);
    try {
      await onConnect();
    } catch (error) {
      setConnectError(
        error instanceof Error ? error.message : "Could not connect to Varial Wallet.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!amountIsValid || parsedAmount === null) return;
    setBusy(true);
    setActionFeedback({ status: "Starting transaction…", isError: false });
    try {
      if (
        await onAction(selectedMethod, parsedAmount, (status, isError = false) =>
          setActionFeedback({ status, isError }),
        )
      ) {
        setAmount("");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="account-dialog wallet-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallet-title"
      >
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">PIPORBIT · STELLAR TESTNET</span>
            <h2 id="wallet-title">Wallet & balance</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={busy}
          >
            <X size={17} />
          </button>
        </div>

        {!address ? (
          <div className="wallet-connect-panel">
            <span className="wallet-connect-icon">
              <Wallet size={22} />
            </span>
            <h3>Connect Varial Wallet</h3>
            <p>
              Use a Varial account on Testnet to sign PipOrbit deposits and transactions. Your
              private key stays in your wallet and is never sent to the backend.
            </p>
            {connectError && (
              <p className="wallet-error" role="alert">
                {connectError}
              </p>
            )}
            <button
              type="button"
              className="connect-demo-button"
              onClick={() => void connect()}
              disabled={busy}
            >
              {busy ? "Connecting…" : "Connect Varial"}
            </button>
          </div>
        ) : (
          <>
            <div className="wallet-connected">
              <span className="wallet-connected-icon">
                <ShieldCheck size={16} />
              </span>
              <span>
                <strong>
                  {address.slice(0, 6)}…{address.slice(-6)}
                </strong>
                <small>Varial · Stellar Testnet</small>
              </span>
              <button type="button" onClick={onDisconnect} disabled={busy}>
                Disconnect
              </button>
            </div>

            <div className="wallet-role-tabs" role="tablist" aria-label="PipOrbit account type">
              <button
                type="button"
                role="tab"
                aria-selected={role === "trader"}
                className={role === "trader" ? "is-selected" : ""}
                onClick={() => {
                  setRole("trader");
                  setOperation("deposit");
                  setAmount("10");
                }}
              >
                Trader
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === "lp"}
                className={role === "lp" ? "is-selected" : ""}
                onClick={() => {
                  setRole("lp");
                  setOperation("deposit");
                  setAmount("1");
                }}
              >
                Liquidity Provider
              </button>
            </div>

            {role === "trader" ? (
              <div className="wallet-metrics">
                <div>
                  <span>Available margin balance</span>
                  <strong>{formatAmount(marginBalance)} XLM</strong>
                </div>
                <div>
                  <span>Reserved margin</span>
                  <strong>{formatAmount(reservedMargin)} XLM</strong>
                </div>
              </div>
            ) : (
              <div className="wallet-metrics">
                <div>
                  <span>Pool liquidity</span>
                  <strong>{formatAmount(pool)} XLM</strong>
                </div>
                <div>
                  <span>Your shares</span>
                  <strong>
                    {formatAmount(lpShares)} / {formatAmount(totalShares)} XLM-share
                  </strong>
                </div>
                <div className="wallet-metric-wide">
                  <span>Estimated share value</span>
                  <strong>{formatAmount(estimatedLpValue)} XLM</strong>
                </div>
              </div>
            )}

            <div className="wallet-operation-tabs" role="group" aria-label="Balance operations">
              <button
                type="button"
                className={operation === "deposit" ? "is-selected" : ""}
                onClick={() => {
                  setOperation("deposit");
                  setAmount(role === "lp" ? "1" : "10");
                }}
              >
                {role === "lp" ? "Add liquidity" : "Deposit margin"}
              </button>
              <button
                type="button"
                className={operation === "withdraw" ? "is-selected" : ""}
                onClick={() => {
                  setOperation("withdraw");
                  setAmount("");
                }}
              >
                {role === "lp" ? "Withdraw shares" : "Withdraw margin"}
              </button>
            </div>

            <div className="wallet-action-panel">
              <label className="form-field" htmlFor="wallet-amount">
                <span>
                  {isLpWithdraw ? "Shares to withdraw" : "Amount"}{" "}
                  <small>{isLpWithdraw ? "XLM-share" : "XLM Testnet"}</small>
                </span>
                <input
                  id="wallet-amount"
                  aria-label={isLpWithdraw ? "LP shares" : "XLM amount"}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  onChange={(event) => setAmount(event.currentTarget.value)}
                  disabled={busy}
                />
              </label>
              {operation === "withdraw" && (
                <button
                  className="wallet-max-button"
                  type="button"
                  onClick={() => setAmount(amountInput(maxAmount))}
                  disabled={busy || maxAmount <= 0n}
                >
                  Max: {formatAmount(maxAmount)} {isLpWithdraw ? "shares" : "XLM"}
                </button>
              )}
              {isLpWithdraw && parsedAmount !== null && totalShares > 0n && (
                <p className="wallet-estimate">
                  Estimated received: {formatAmount((parsedAmount * pool) / totalShares)} XLM
                </p>
              )}
              {isLpDeposit ? (
                <p className="wallet-note">
                  <LockKeyhole size={14} /> Minimum 1 XLM. Adding liquidity restarts the lock for
                  {` ${formatLockDuration(lpLockSeconds)} on your LP shares.`}
                </p>
              ) : isLpWithdraw ? (
                <p className="wallet-note">
                  <LockKeyhole size={14} /> Shares are locked for {formatLockDuration(lpLockSeconds)} after deposit. Withdrawals also depend on
                  available liquidity that is not reserved.
                </p>
              ) : operation === "withdraw" ? (
                <p className="wallet-note">
                  Only available margin can be withdrawn; margin reserved for orders or positions is
                  excluded.
                </p>
              ) : (
                <p className="wallet-note">
                  Depositing transfers Testnet XLM to the PipOrbit contract after you approve the
                  transaction in Varial.
                </p>
              )}
              {!contractReady && (
                <p className="wallet-error" role="alert">
                  VITE_CONTRACT_ID is not configured for the frontend.
                </p>
              )}
              {accountError && (
                <p className="wallet-error" role="alert">
                  Account data: {accountError}
                </p>
              )}
              {accountLoading && (
                <p className="wallet-loading" role="status">
                  Refreshing balance from the contract…
                </p>
              )}
              {actionFeedback && (
                <p
                  className={actionFeedback.isError ? "wallet-error" : "wallet-loading"}
                  role={actionFeedback.isError ? "alert" : "status"}
                >
                  {actionFeedback.status}
                </p>
              )}
              {amount === "" || parsedAmount !== null ? null : (
                <p className="wallet-error" role="alert">
                  Enter an amount with up to 7 decimal places.
                </p>
              )}
              {amountTooLarge && (
                <p className="wallet-error" role="alert">
                  Amount exceeds the available balance.
                </p>
              )}
              {isLpDeposit && parsedAmount !== null && parsedAmount < MIN_LP_DEPOSIT && (
                <p className="wallet-error" role="alert">
                  The minimum LP deposit is 1 XLM.
                </p>
              )}
              <button
                type="button"
                className="connect-demo-button wallet-submit"
                onClick={() => void submit()}
                disabled={
                  busy ||
                  !contractReady ||
                  !amountIsValid ||
                  (operation === "withdraw" && maxAmount === 0n)
                }
              >
                {busy
                  ? "Waiting for transaction…"
                  : selectedMethod === "deposit"
                    ? "Deposit margin"
                    : selectedMethod === "withdraw"
                      ? "Withdraw margin"
                      : selectedMethod === "add_liquidity"
                        ? "Deposit to LP pool"
                        : "Withdraw LP shares"}
              </button>
              <p className="wallet-signing-note">
                Transactions are signed by Varial and processed directly on Soroban Testnet. The
                backend only provides market data.
              </p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
