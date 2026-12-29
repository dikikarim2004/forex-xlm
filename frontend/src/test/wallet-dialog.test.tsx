import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { WalletDialog } from "@/components/WalletDialog";
import { parseXlmAmount } from "@/lib/wallet-amount";

describe("parseXlmAmount", () => {
  it("converts XLM to stroops without floating-point rounding", () => {
    expect(parseXlmAmount("1")).toBe(10_000_000n);
    expect(parseXlmAmount("0.0000001")).toBe(1n);
    expect(parseXlmAmount("12.3456789")).toBe(123_456_789n);
  });

  it("rejects malformed or over-precision values", () => {
    expect(parseXlmAmount("1.00000001")).toBeNull();
    expect(parseXlmAmount("-1")).toBeNull();
    expect(parseXlmAmount("1e2")).toBeNull();
    expect(parseXlmAmount("")).toBeNull();
  });
});

describe("WalletDialog LP withdrawal feedback", () => {
  it("keeps the wallet approval stage visible when a withdrawal is still pending", async () => {
    let finishAction!: (success: boolean) => void;
    const onAction = async (
      _method: "deposit" | "withdraw" | "add_liquidity" | "remove_liquidity",
      _amount: bigint,
      onProgress: (status: string, isError?: boolean) => void,
    ) => {
      onProgress("Waiting for transaction approval in Varial Wallet…");
      return new Promise<boolean>((resolve) => {
        finishAction = resolve;
      });
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <WalletDialog
          address="GTESTADDRESS"
          account={[0n, [], [], 100_000_000n, 100_000_000n, 100_000_000n]}
          accountError={undefined}
          accountLoading={false}
          contractReady={true}
          onClose={() => {}}
          onConnect={async () => "GTESTADDRESS"}
          onDisconnect={() => {}}
          onAction={onAction}
        />,
      );
    });

    const click = async (element: Element) =>
      act(async () => {
        element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    const clickText = async (selector: string, text: string) => {
      const element = [...container.querySelectorAll(selector)].find(
        (candidate) => candidate.textContent?.trim() === text,
      );
      if (!element) throw new Error(`Could not find ${text}`);
      await click(element);
    };

    await clickText('[role="tab"]', "Liquidity Provider");
    await clickText("button", "Withdraw shares");
    await click(container.querySelector(".wallet-max-button")!);
    await click(container.querySelector(".wallet-submit")!);

    expect(container.querySelector(".wallet-loading")?.textContent).toBe(
      "Waiting for transaction approval in Varial Wallet…",
    );
    expect(container.querySelector<HTMLButtonElement>(".wallet-submit")?.disabled).toBe(true);
    expect(container.querySelector<HTMLInputElement>("#wallet-amount")?.value).toBe("10");
    await act(async () => finishAction(false));
    await act(async () => root.unmount());
    container.remove();
  });
});
