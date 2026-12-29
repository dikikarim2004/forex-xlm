import { createFileRoute } from "@tanstack/react-router";
import { proxyMarketRequest } from "@/lib/market-proxy";

const backendOrigin = import.meta.env["VITE_BACKEND_URL"] || "http://127.0.0.1:8787";

export const Route = createFileRoute("/api/market")({
  server: {
    handlers: {
      GET: ({ request }) => proxyMarketRequest(request, backendOrigin),
    },
  },
});
