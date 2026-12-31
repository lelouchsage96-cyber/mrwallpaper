import { createFileRoute } from "@tanstack/react-router";
import { hearFromPatreon } from "@/lib/pro/patreon";
import { patreonApp } from "@/lib/server/pro.server";

/** Patreon calls this when someone joins, changes or cancels. Only messages with the right signature count. */
export const Route = createFileRoute("/api/patreon/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const signature = request.headers.get("x-patreon-signature") ?? "";
        // Turned away before anything is read, so noise costs nothing.
        if (!/^[0-9a-f]{32}$/i.test(signature)) return new Response(null, { status: 401 });
        if (Number(request.headers.get("content-length")) > 512 * 1024) return new Response(null, { status: 413 });
        const app = await patreonApp();
        if (!app) return new Response(null, { status: 503 });
        try {
          const body = new Uint8Array(await request.arrayBuffer());
          return new Response(null, { status: await hearFromPatreon(app, body, signature) });
        } catch (error) {
          // Anything but a 2xx makes Patreon send it again later.
          console.error("[pro] message", error);
          return new Response(null, { status: 500 });
        }
      },
    },
  },
});
