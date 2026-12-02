import { createMiddleware } from "@tanstack/react-start";
import { PUBLIC_CACHE_TAG, publicDocumentHeaders } from "@/lib/cache-headers";

/**
 * Make published changes visible on cached public pages.
 *
 * Public pages and public data are cached at Vercel's CDN for up to a day and
 * tagged `PUBLIC_CACHE_TAG`. After an admin change that affects what visitors
 * see (publish, edit, approve, feature, category or settings change) this marks
 * every tagged response stale: the CDN keeps serving it while re-rendering it in
 * the background on the next request, so nothing is rebuilt until it is asked
 * for. It also clears this instance's in-memory read cache.
 *
 * Outside Vercel (local dev, tests) `invalidateByTag` resolves without doing
 * anything. Failures are logged, never thrown: a publish must not fail because
 * the cache could not be told — the 24-hour expiry is the fallback.
 */
export async function invalidatePublicContent(reason: string): Promise<void> {
  const memory = (globalThis as { __mrwallpaperPublicReadCache__?: Map<string, unknown> })
    .__mrwallpaperPublicReadCache__;
  memory?.clear();
  try {
    const { invalidateByTag } = await import("@vercel/functions");
    await invalidateByTag(PUBLIC_CACHE_TAG);
    if (process.env.VERCEL) console.info(`[cache] invalidated ${PUBLIC_CACHE_TAG} after ${reason}`);
  } catch (err) {
    console.error(`[cache] invalidate ${PUBLIC_CACHE_TAG} after ${reason} failed`, err);
  }
}

/**
 * Server-function middleware for admin writes that change public content.
 * Runs after the handler succeeds; a handler that throws skips invalidation.
 */
export const invalidatesPublicContent = (reason: string) =>
  createMiddleware({ type: "function" }).server(async ({ next }) => {
    const result = await next();
    await invalidatePublicContent(reason);
    return result;
  });

/**
 * Let Vercel's CDN hold a server-function response — only for functions whose
 * result is the same for every visitor (no session is read).
 *
 * Applies only when the current request IS the `GET /_serverFn/...` call. The
 * same functions also run inside server rendering, where a response header
 * would land on the page instead; that case is left to the route's own headers.
 */
export async function cachePublicServerFnResponse(edgeCache: string): Promise<void> {
  try {
    const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
    const request = getRequest();
    if (!request || request.method !== "GET") return;
    if (!new URL(request.url).pathname.startsWith("/_serverFn/")) return;
    for (const [name, value] of Object.entries(publicDocumentHeaders(edgeCache))) {
      setResponseHeader(name as "Cache-Control", value);
    }
  } catch {
    // Outside a request (tests, build): nothing to set.
  }
}

/** Middleware form of `cachePublicServerFnResponse`, applied after the handler succeeds. */
export const publicServerFnCache = (edgeCache: string) =>
  createMiddleware({ type: "function" }).server(async ({ next }) => {
    const result = await next();
    await cachePublicServerFnResponse(edgeCache);
    return result;
  });
