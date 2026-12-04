/**
 * Which database reads may be answered from the catalog snapshot instead of Neon.
 *
 * Pure functions (no server or database imports), so they can be unit tested. The
 * snapshot itself lives in `src/lib/server/catalog-snapshot.ts`.
 */
import { isPublicCatalogPath } from "./public-documents.ts";

/** Paths that must always read live data, whoever asks. */
const LIVE_PREFIXES = ["/ops", "/studio", "/api/"];

export type SnapshotRequest = {
  method: string;
  url: string;
  cookie: string | null;
  authorization: string | null;
};

/** A Better Auth session cookie (any prefix, e.g. `__Secure-` or `__Host-`). */
export function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((pair) => {
    const name = pair.split("=", 1)[0]?.trim() ?? "";
    return name.endsWith("session_token");
  });
}

/**
 * True when this request's reads may come from the snapshot:
 * - public catalog documents, which are always rendered as a guest (see
 *   `optionalAuthMiddleware`), whoever asks;
 * - any other GET from a visitor with no session, outside admin and API paths.
 *
 * Signed-in visitors' own requests (favourites, downloads, notifications) and
 * all admin work keep reading Neon.
 */
export function snapshotEligible(req: SnapshotRequest): boolean {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  let pathname: string;
  try {
    pathname = new URL(req.url).pathname;
  } catch {
    return false;
  }
  if (LIVE_PREFIXES.some((prefix) => pathname === prefix.replace(/\/$/, "") || pathname.startsWith(prefix))) {
    return false;
  }
  if (isPublicCatalogPath(pathname)) return true;
  if (req.authorization?.trim()) return false;
  return !hasSessionCookie(req.cookie);
}

/**
 * A statement that only reads. Anything that could write (or lock rows) goes to
 * Neon even inside a snapshot-eligible request, so a write is never lost in the
 * in-memory copy.
 */
export function isReadOnlyStatement(text: string): boolean {
  const body = text.replace(/--[^\n]*/g, " ").trim().toLowerCase();
  if (!/^[(\s]*(select|with)\b/.test(body)) return false;
  return !/\b(insert|update|delete|merge|truncate|nextval|setval|pg_advisory\w*)\b/.test(body);
}
