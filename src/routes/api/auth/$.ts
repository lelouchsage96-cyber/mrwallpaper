import { createFileRoute } from "@tanstack/react-router";
import { withFreshReads } from "@/lib/auth/fresh-reads.server";
import { auth } from "@/lib/auth/server";

/** Signing in, up or out: needs rows as they are now, not a cached copy. */
function handleFresh(request: Request): Promise<Response> {
  return withFreshReads(async (state) => {
    const response = await auth.handler(request);
    if (!state.mailFailed) return response;
    return Response.json({ code: "CODE_NOT_SENT", message: "The email could not be sent" }, { status: 502 });
  });
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      // Session checks may come from the cache; the Google callback may not.
      GET: ({ request }) =>
        new URL(request.url).pathname.endsWith("/get-session") ? auth.handler(request) : handleFresh(request),
      POST: ({ request }) => handleFresh(request),
    },
  },
});
