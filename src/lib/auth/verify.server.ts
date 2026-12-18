import { getRequest } from "@tanstack/react-start/server";
import { gateIdentityEnabled } from "./gate-identity.server";
import { auth, authConfigured, SESSION_TOKEN_COOKIE } from "./server";
import { GATE_IDENTITY_HEADER } from "./gate-identity.server";

/**
 * Server-side session resolution (server-only).
 *
 * Because this app runs its OWN Better Auth at same-origin `/api/auth/*`, the
 * session cookie is sent with every request to this app — server functions AND
 * SSR loaders included. So we resolve the user straight from the request cookies
 * via `auth.api.getSession` (no client-minted JWT needed). Never trust a
 * client-supplied user id — only the result of this verification.
 */

/** True when a real database is configured server-side. */
const databaseConfigured =
  (typeof __DEPLOY_TARGET__ !== "undefined" && __DEPLOY_TARGET__ === "cloudflare") || Boolean(process.env.DATABASE_URL?.trim());

/** Re-export so callers can branch on it without importing `server.ts`. */
export { authConfigured };

if (databaseConfigured && !authConfigured) {
  console.error(
    "[auth] DATABASE_URL is set but auth is disabled (VITE_AUTH_ENABLED=false) " +
      "— requireUserId() will reject every request (fail closed) rather than " +
      "share one dev user on a real database.",
  );
}

/** Dev fallback user id, used only when auth is disabled (VITE_AUTH_ENABLED=false). */
export const DEV_USER_ID = "dev-user";

/**
 * Thrown by `requireUserId` when the caller has no valid session. Carries
 * `status: 401`; the message is a stable contract — match
 * `err.message === "Unauthorized"` client-side to send the visitor to sign-in.
 */
export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

export type VerifiedUser = { id: string; email: string | null };

/**
 * Resolve the signed-in user from the current request, or `null` when auth isn't
 * configured / nobody is signed in. Safe to call from server functions and SSR
 * loaders.
 *
 * `bearerToken` is for the LIVE PREVIEW: the app runs in a partitioned iframe
 * whose cookies don't reach the server, so `authMiddleware` forwards the session
 * as a bearer token, which we present as `Authorization: Bearer …` (the `bearer`
 * plugin resolves it). When deployed no token is passed and the cookie is used.
 */
export async function getSessionUser(
  bearerToken?: string,
): Promise<VerifiedUser | null> {
  try {
    if (!authConfigured && !gateIdentityEnabled()) return null;
    let request: Request | null = null;
    try {
      request = getRequest();
    } catch (err) {
      console.error("[auth] getRequest", err);
      return null;
    }
    if (!request) return null;

    // Most public requests are anonymous. Avoid calling Better Auth (and
    // therefore Postgres) when there is no credential to resolve. This fast
    // path is important on Neon Free because otherwise every public server
    // function request wakes the database just to discover that no session
    // exists.
    const inboundAuthorization = request.headers.get("authorization")?.trim();
    const cookieHeader = request.headers.get("cookie") ?? "";
    const hasSessionCookie = cookieHeader
      .split(";")
      .some((pair) => pair.trim().startsWith(`${SESSION_TOKEN_COOKIE}=`));
    const hasGateIdentity = Boolean(
      request.headers.get(GATE_IDENTITY_HEADER)?.trim(),
    );
    if (
      !bearerToken &&
      !inboundAuthorization &&
      !hasSessionCookie &&
      !hasGateIdentity
    ) {
      return null;
    }

    let headers = request.headers;
    if (bearerToken) {
      headers = new Headers(request.headers);
      headers.set("Authorization", `Bearer ${bearerToken}`);
    }
    const session = await auth.api.getSession({ headers });
    if (!session?.user) return null;
    return { id: session.user.id, email: session.user.email ?? null };
  } catch (err) {
    console.error("[auth] getSessionUser", err);
    return null;
  }
}

/**
 * Resolve the current user id for a server function, or throw when unauthorized.
 * Prefer `authMiddleware` (`./middleware`), which calls this for you.
 * - Auth enabled -> the verified session user id; throws
 *   `UnauthorizedError` when signed out. Works in the sandbox preview too (real
 *   sign-in via the baked preview client).
 * - Auth disabled (`VITE_AUTH_ENABLED=false`) + `DATABASE_URL` set -> throw (fail
 *   closed): one shared dev user on a real database would let every visitor
 *   read/write everyone's rows.
 * - Auth disabled + no database -> the shared dev user id.
 */
export async function requireUserId(bearerToken?: string): Promise<string> {
  if (!authConfigured && !gateIdentityEnabled()) {
    if (databaseConfigured) {
      throw new Error(
        "Auth is disabled (VITE_AUTH_ENABLED=false) but DATABASE_URL is set — " +
          "refusing to fall back to the shared dev user against a real database.",
      );
    }
    return DEV_USER_ID;
  }
  const user = await getSessionUser(bearerToken);
  if (!user) throw new UnauthorizedError();
  return user.id;
}
