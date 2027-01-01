import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser } from "@/lib/auth/verify.server";
import { proAccess } from "@/lib/pro/member";
import { connectMember, connectOwner } from "@/lib/pro/patreon";
import { openStep } from "@/lib/pro/secrets";
import { holdCatalog, isAdmin, patreonApp, siteSecret } from "@/lib/server/pro.server";

const back = (location: string) =>
  new Response(null, {
    status: 302,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Set-Cookie": "mw_patreon=; Path=/auth/patreon; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    },
  });

/** Patreon sends people back here with their answer. This exact address is registered at Patreon. */
export const Route = createFileRoute("/auth/patreon/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const query = new URL(request.url).searchParams;
        const nonce = /(?:^|;\s*)mw_patreon=([\w-]+)/.exec(request.headers.get("cookie") ?? "")?.[1] ?? "";
        const step = openStep(siteSecret(), query.get("state") ?? "", nonce, Date.now());
        // Not the visit that asked, or it took too long: start again.
        if (!step) return back("/pro?patreon=again");
        const page = step.as === "owner" ? "/ops/pro" : "/pro";
        const code = query.get("code");
        if (!code) return back(`${page}?patreon=no`);
        const [user, app] = await Promise.all([getSessionUser(), patreonApp()]);
        if (!app || user?.id !== step.userId) return back(`${page}?patreon=again`);
        try {
          if (step.as === "owner") {
            if (!(await isAdmin(user.id))) return back("/pro");
            const { messages } = await connectOwner(app, code);
            holdCatalog(await app.store.catalog());
            return back(`/ops/pro?patreon=${messages ? "ok" : "daily"}`);
          }
          const { member, moved } = await connectMember(app, user.id, code);
          const pro = proAccess(member, Date.now()).pro;
          return back(`/pro?patreon=${pro ? (moved ? "moved" : "ok") : "join"}`);
        } catch (error) {
          console.error("[pro] connect", error);
          return back(`${page}?patreon=error`);
        }
      },
    },
  },
});
