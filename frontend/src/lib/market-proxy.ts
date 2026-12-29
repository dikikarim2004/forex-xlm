const timeframes = new Set(["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1", "MN"]);

export async function proxyMarketRequest(
  request: Request,
  backendOrigin: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const incoming = new URL(request.url);
  const symbol = incoming.searchParams.get("symbol") ?? "";
  const timeframe = incoming.searchParams.get("tf") ?? "";
  if (!/^[A-Z]{6}$/.test(symbol) || !timeframes.has(timeframe)) {
    return Response.json({ error: "Invalid market query" }, { status: 400 });
  }

  try {
    const target = new URL("/market", backendOrigin);
    target.searchParams.set("symbol", symbol);
    target.searchParams.set("tf", timeframe);
    const upstream = await fetcher(target, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5_000),
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "cache-control": "no-store",
        "content-type": upstream.headers.get("content-type") ?? "application/json",
      },
    });
  } catch (error) {
    console.error("PipOrbit market backend request failed", error);
    return Response.json(
      { error: "Market data backend unavailable" },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
