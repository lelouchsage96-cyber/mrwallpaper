/**
 * Cache-Control values for server-rendered documents and public data.
 *
 * Public catalog pages render identically for everyone: `optionalAuthMiddleware`
 * skips the session on those paths (see `isPublicCatalogPath` in
 * `src/lib/public-documents.ts`), so the document never carries a visitor's
 * state and the CDN may hold one copy for all of them.
 *
 * A day at the edge, then up to a week of stale-while-revalidate: a crawler
 * sweeping ~1,500 catalog URLs is answered by the CDN rather than by a function,
 * so it no longer wakes Postgres once an hour per page. Publishing or editing
 * content invalidates every response tagged `PUBLIC_CACHE_TAG`
 * (`src/lib/server/public-cache.ts`), so updates do not wait for the day to pass.
 *
 * Only send these headers from a route after adding its path to
 * `isPublicCatalogPath`. Caching a document that was rendered with a session
 * would put one visitor's favourites in front of everybody else.
 */
export const PUBLIC_EDGE_CACHE = "max-age=86400, stale-while-revalidate=604800";

/**
 * What browsers (and any cache other than Vercel's) see: always check back.
 * The long lifetime lives only in `Vercel-CDN-Cache-Control`, which Vercel's
 * CDN reads and does not forward. Browsers honour `stale-while-revalidate` too,
 * so putting it in `Cache-Control` would let a visitor's own browser keep stale
 * pages and data for days, out of reach of publish-time invalidation.
 */
export const PUBLIC_BROWSER_CACHE = "public, max-age=0, must-revalidate";

/**
 * One tag on every publicly cached response, so a content change can mark all of
 * them stale at once. Invalidation is cheap: entries are only re-rendered when
 * someone next asks for them.
 */
export const PUBLIC_CACHE_TAG = "mw-public";

/** Headers for a public catalog document (and public, visitor-independent data). */
export function publicDocumentHeaders(edgeCache: string = PUBLIC_EDGE_CACHE): Record<string, string> {
  return {
    "Cache-Control": PUBLIC_BROWSER_CACHE,
    "Vercel-CDN-Cache-Control": edgeCache,
    "Vercel-Cache-Tag": PUBLIC_CACHE_TAG,
  };
}

/** Admin-editable settings read by every visitor (app config, ad settings). */
export const SETTINGS_EDGE_CACHE = "max-age=600, stale-while-revalidate=86400";

/**
 * Query-shaped and personalized documents. Search and filter results are
 * unbounded in number and noindex, so caching them at the edge buys nothing and
 * risks mixing visitors together.
 */
export const PRIVATE_DOCUMENT_CACHE = "private, no-store";
