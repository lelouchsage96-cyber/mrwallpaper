import { createFileRoute } from "@tanstack/react-router";

/**
 * The deploy id this server was built from. Open tabs and installed iPhone apps
 * compare it with the id their own bundle was built from; a mismatch means a
 * newer deploy is live and they offer a refresh. No database, never cached.
 */
export const Route = createFileRoute("/version.json")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify({ build: __APP_BUILD__ }), {
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store, max-age=0",
            "x-robots-tag": "noindex",
          },
        }),
    },
  },
});
