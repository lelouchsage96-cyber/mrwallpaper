/**
 * Cache-Control values for server-rendered documents.
 *
 * Public catalog pages render identically for everyone: `optionalAuthMiddleware`
 * skips the session on those paths, so the document never carries a visitor's
 * state and the CDN may hold one copy for all of them. An hour at the edge with
 * a day of stale-while-revalidate means a crawler sweeping the catalog is
 * answered by the CDN rather than by a function — and so never wakes Postgres.
 *
 * Only add a path here after adding it to `isPublicCatalogDocumentRequest` in
 * `src/lib/server/optional-auth.ts`. Caching a document that was rendered with a
 * session would put one visitor's favourites in front of everybody else.
 */
export const PUBLIC_DOCUMENT_CACHE =
  "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";

/**
 * Query-shaped and personalized documents. Search and filter results are
 * unbounded in number and noindex, so caching them at the edge buys nothing and
 * risks mixing visitors together.
 */
export const PRIVATE_DOCUMENT_CACHE = "private, no-store";
