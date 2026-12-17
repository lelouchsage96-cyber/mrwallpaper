import { createHash } from "node:crypto";

/**
 * Pretty public names can point at a replacement asset; media IDs are versioned.
 *
 * The unversioned values matter for compute: every `/media/<slug>-thumb.jpg`
 * miss resolves its target with a database read, and on a fresh instance that
 * read first restores the catalog snapshot (about 2.5 s of CPU) just to answer
 * with a redirect. An hour in the browser and a week at the edge, with 30 days
 * of stale serving, keeps that rare. Replacing a published image therefore
 * takes up to a week to roll over for a visitor who has already seen it.
 */
export function mediaCacheHeaders(versioned = false): Record<string, string> {
  const browser = versioned ? "public, max-age=31536000, immutable" : "public, max-age=3600";
  const edge = versioned
    ? "public, s-maxage=31536000"
    : "public, s-maxage=604800, stale-while-revalidate=2592000";
  return {
    "Cache-Control": browser,
    "CDN-Cache-Control": edge,
    "Vercel-CDN-Cache-Control": edge,
    "X-Content-Type-Options": "nosniff",
  };
}

export function mediaBytesResponse(
  request: Request,
  bytes: Uint8Array,
  headers: Record<string, string>,
) {
  const etag = `"${createHash("sha256").update(bytes).digest("hex")}"`;
  const responseHeaders = { ...headers, ETag: etag };
  const matches = request.headers
    .get("if-none-match")
    ?.split(",")
    .some((tag) => {
      const candidate = tag.trim().replace(/^W\//, "");
      return candidate === "*" || candidate === etag;
    });
  if (matches) return new Response(null, { status: 304, headers: responseHeaders });
  return new Response(request.method === "HEAD" ? null : new Uint8Array(bytes), {
    headers: { ...responseHeaders, "Content-Length": String(bytes.byteLength) },
  });
}
