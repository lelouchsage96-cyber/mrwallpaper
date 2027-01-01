import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser } from "@/lib/auth/verify.server";
import { CONNECT_PATH } from "@/lib/pro/join";
import { authorizeUrl, keyFault, keysRefused } from "@/lib/pro/patreon";
import { packStep } from "@/lib/pro/secrets";
import { isAdmin, patreonApp, siteSecret } from "@/lib/server/pro.server";

const TEN_MINUTES = 10 * 60;

const go = (location: string, cookie?: string) =>
  new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store", ...(cookie ? { "Set-Cookie": cookie } : {}) },
  });

/** "Connect Patreon": sends the visitor to Patreon to say yes. `?as=owner` connects the site's own page. */
export const Route = createFileRoute("/auth/patreon/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const query = new URL(request.url).searchParams;
        const as = query.get("as") === "owner" ? "owner" : "member";
        const user = await getSessionUser();
        if (!user) {
          // Came straight from signing in and still nobody: sending them back would go round in circles.
          if (query.get("from") === "login") return go("/pro?patreon=again");
          return go(`/login?next=${encodeURIComponent(as === "owner" ? "/ops/pro" : `${CONNECT_PATH}?from=login`)}`);
        }
        if (as === "owner" && !(await isAdmin(user.id))) return go("/pro");
        const app = await patreonApp();
        if (!app) return go(as === "owner" ? "/ops/pro?patreon=keys" : "/pro?patreon=error");
        if (as === "owner") {
          // Patreon's own page only says "invalid client", so look first and say it in plain words.
          const fault = keyFault(app) ?? ((await keysRefused(app)) ? "refused" : null);
          if (fault) return go(`/ops/pro?patreon=${fault}`);
        }
        const nonce = crypto.randomUUID();
        const state = packStep(siteSecret(), { userId: user.id, as, nonce, expires: Date.now() + TEN_MINUTES * 1_000 });
        return go(
          authorizeUrl(app, as, state),
          `mw_patreon=${nonce}; Path=/auth/patreon; Max-Age=${TEN_MINUTES}; HttpOnly; Secure; SameSite=Lax`,
        );
      },
    },
  },
});
