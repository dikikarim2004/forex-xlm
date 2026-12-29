import { beforeEach, describe, expect, it, vi } from "vitest";
import { Networks } from "@stellar/stellar-sdk";

const wallet = vi.hoisted(() => ({
  isConnected: vi.fn(),
  isAllowed: vi.fn(),
  getAddress: vi.fn(),
  getNetworkDetails: vi.fn(),
}));

vi.mock("@stellar/varial-sdk", () => wallet);

import { restoreWalletAddress } from "@/lib/stellar";

const address = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

describe("wallet address restoration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    wallet.isConnected.mockResolvedValue({ isConnected: true });
    wallet.isAllowed.mockResolvedValue({ isAllowed: true });
    wallet.getAddress.mockResolvedValue({ address });
    wallet.getNetworkDetails.mockResolvedValue({ networkPassphrase: Networks.TESTNET });
  });

  it("restores only the previously saved, currently allowed Testnet account", async () => {
    await expect(restoreWalletAddress(address)).resolves.toBe(address);
  });

  it("does not restore when the wallet is disconnected or no longer allowed", async () => {
    wallet.isConnected.mockResolvedValue({ isConnected: false });
    await expect(restoreWalletAddress(address)).resolves.toBeNull();

    wallet.isConnected.mockResolvedValue({ isConnected: true });
    wallet.isAllowed.mockResolvedValue({ isAllowed: false });
    await expect(restoreWalletAddress(address)).resolves.toBeNull();
  });

  it("rejects a changed account or a non-Testnet wallet", async () => {
    wallet.getAddress.mockResolvedValue({ address: `${address.slice(0, -1)}G` });
    await expect(restoreWalletAddress(address)).rejects.toThrow("differs from the saved account");

    wallet.getAddress.mockResolvedValue({ address });
    wallet.getNetworkDetails.mockResolvedValue({ networkPassphrase: Networks.PUBLIC });
    await expect(restoreWalletAddress(address)).rejects.toThrow("Switch Varial Wallet to Testnet.");
  });
});
