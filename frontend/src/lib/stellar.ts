// Varial (formerly Freighter) + PipOrbit contract calls, testnet only.
import {
  rpc,
  Account,
  Address,
  Contract,
  Keypair,
  TransactionBuilder,
  Networks,
  nativeToScVal,
  scValToNative,
  BASE_FEE,
  type xdr,
} from "@stellar/stellar-sdk";

const server = new rpc.Server("https://soroban-testnet.stellar.org");
export const CONTRACT_ID = import.meta.env["VITE_CONTRACT_ID"] as string | undefined;

export const arg = {
  addr: (a: string) => new Address(a).toScVal(),
  sym: (s: string) => nativeToScVal(s, { type: "symbol" }),
  i128: (n: bigint | number) => nativeToScVal(BigInt(n), { type: "i128" }),
  u64: (n: bigint | number) => nativeToScVal(BigInt(n), { type: "u64" }),
  bool: (b: boolean) => nativeToScVal(b),
};

export async function connectWallet() {
  const wallet = await import("@stellar/varial-sdk");
  if (!(await wallet.isConnected()).isConnected)
    throw new Error("Install the Varial Wallet extension (formerly Freighter).");
  const access = await wallet.requestAccess();
  if (access.error) throw new Error(access.error.message);
  const net = await wallet.getNetworkDetails();
  if (net.networkPassphrase !== Networks.TESTNET)
    throw new Error("Switch Varial Wallet to Testnet.");
  return access.address;
}

export async function restoreWalletAddress(expectedAddress: string) {
  const wallet = await import("@stellar/varial-sdk");
  const connection = await wallet.isConnected();
  if (connection.error) throw new Error(connection.error.message);
  if (!connection.isConnected) return null;

  const allowed = await wallet.isAllowed();
  if (allowed.error) throw new Error(allowed.error.message);
  if (!allowed.isAllowed) return null;

  const [account, network] = await Promise.all([wallet.getAddress(), wallet.getNetworkDetails()]);
  if (account.error) throw new Error(account.error.message);
  if (network.error) throw new Error(network.error.message);
  if (network.networkPassphrase !== Networks.TESTNET)
    throw new Error("Switch Varial Wallet to Testnet.");
  if (account.address !== expectedAddress)
    throw new Error("The active Varial Wallet account differs from the saved account. Reconnect your wallet.");

  return account.address;
}

function build(source: Account, method: string, args: xdr.ScVal[]) {
  if (!CONTRACT_ID) throw new Error("VITE_CONTRACT_ID is not set.");
  return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(CONTRACT_ID).call(method, ...args))
    .setTimeout(60)
    .build();
}

export async function read(method: string, args: xdr.ScVal[]) {
  const sim = await server.simulateTransaction(
    build(new Account(Keypair.random().publicKey(), "0"), method, args),
  );
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result!.retval);
}

export async function invoke(
  address: string,
  method: string,
  args: xdr.ScVal[],
  onProgress?: (status: string) => void,
) {
  const wallet = await import("@stellar/varial-sdk");
  const network = await wallet.getNetworkDetails();
  if (network.networkPassphrase !== Networks.TESTNET)
    throw new Error("Switch Varial Wallet to Testnet.");
  onProgress?.("Preparing and simulating the Soroban transaction…");
  const tx = await server.prepareTransaction(build(await server.getAccount(address), method, args));
  onProgress?.("Waiting for transaction approval in Varial Wallet…");
  const signed = await wallet.signTransaction(tx.toXDR(), {
    networkPassphrase: Networks.TESTNET,
    address,
  });
  if (signed.error) throw new Error(signed.error.message);
  onProgress?.("Submitting transaction to Stellar Testnet…");
  const sent = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.TESTNET),
  );
  if (sent.status !== "PENDING") throw new Error(`Transaction rejected: ${sent.status}`);
  onProgress?.("Transaction submitted; waiting for Testnet confirmation…");
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS") throw new Error(`Transaction failed: ${sent.hash}`);
}
