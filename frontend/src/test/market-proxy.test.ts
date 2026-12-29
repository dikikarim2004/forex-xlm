import { describe, expect, it } from "vitest";
import { proxyMarketRequest } from "@/lib/market-proxy";

describe("market API proxy", () => {
  it("forwards only validated query parameters to the configured backend", async () => {
    let target: URL | undefined;
    const response = await proxyMarketRequest(
      new Request("https://piporbit.test/api/market?symbol=EURUSD&tf=H1&host=invalid"),
      "http://127.0.0.1:8787",
      async (input) => {
        target = new URL(String(input));
        return Response.json({ source: "mt5", quotes: [] });
      },
    );

    expect(target?.origin).toBe("http://127.0.0.1:8787");
    expect(target?.pathname).toBe("/market");
    expect(target?.search).toBe("?symbol=EURUSD&tf=H1");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ source: "mt5" });
  });

  it("rejects invalid queries without calling the backend", async () => {
    let called = false;
    const response = await proxyMarketRequest(
      new Request("https://piporbit.test/api/market?symbol=EURUSD&tf=BAD"),
      "http://127.0.0.1:8787",
      async () => {
        called = true;
        return Response.json({});
      },
    );

    expect(response.status).toBe(400);
    expect(called).toBe(false);
  });

  it("returns an explicit gateway error when the backend cannot be reached", async () => {
    const response = await proxyMarketRequest(
      new Request("https://piporbit.test/api/market?symbol=GBPUSD&tf=M5"),
      "http://127.0.0.1:8787",
      async () => {
        throw new Error("offline");
      },
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "Market data backend unavailable",
    });
  });
});
