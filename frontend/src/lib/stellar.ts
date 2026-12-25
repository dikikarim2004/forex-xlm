// Varial (formerly Freighter) + PipOrbit contract calls, testnet only.
import { rpc, Account, Address, Contract, Keypair, TransactionBuilder, Networks, nativeToScVal, scValToNative, BASE_FEE, type xdr } from "@stellar/stellar-sdk";

const server = new rpc.Server("https://soroban-testnet.stellar.org");
export const CONTRACT_ID = import.meta.env['VITE_CONTRACT_ID'] as string | undefined;

export const arg = {
  addr: (a: string) => new Address(a).toScVal(),
  sym: (s: string) => nativeToScVal(s, { type: "symbol" }),
  i128: (n: bigint | number) => nativeToScVal(BigInt(n), { type: "i128" }),
  u64: (n: bigint | number) => nativeToScVal(BigInt(n), { type: "u64" }),
  bool: (b: boolean) => nativeToScVal(b),
};

export async function connectWallet() {
  const wallet = await import("@stellar/varial-sdk");
  if (!(await wallet.isConnected()).isConnected) throw new Error("Pasang ekstensi Varial Wallet (sebelumnya Freighter).");
  const access = await wallet.requestAccess();
  if (access.error) throw new Error(access.error.message);
  const net = await wallet.getNetworkDetails();
  if (net.networkPassphrase !== Networks.TESTNET) throw new Error("Ubah jaringan Varial ke Testnet.");
  return access.address;
}

function build(source: Account, method: string, args: xdr.ScVal[]) {
  if (!CONTRACT_ID) throw new Error("VITE_CONTRACT_ID belum diisi.");
  return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(CONTRACT_ID).call(method, ...args)).setTimeout(60).build();
}

export async function read(method: string, args: xdr.ScVal[]) {
  const sim = await server.simulateTransaction(build(new Account(Keypair.random().publicKey(), "0"), method, args));
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result!.retval);
}

export async function invoke(address: string, method: string, args: xdr.ScVal[]) {
  const wallet = await import("@stellar/varial-sdk");
  const tx = await server.prepareTransaction(build(await server.getAccount(address), method, args));
  const signed = await wallet.signTransaction(tx.toXDR(), { networkPassphrase: Networks.TESTNET, address });
  if (signed.error) throw new Error(signed.error.message);
  const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.TESTNET));
  if (sent.status !== "PENDING") throw new Error(`Transaksi ditolak: ${sent.status}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS") throw new Error(`Transaksi gagal: ${sent.hash}`);
}
