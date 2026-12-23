/**
 * The page to return to after signing in, taken from `?next=`. Only a path on
 * this site is accepted: "//example.com", "/\\example.com" and their encoded
 * or tab-padded forms are other websites to a browser, so they fall back.
 */
export function safeNextPath(value: unknown, fallback = "/app"): string {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  const base = "https://site.invalid";
  try {
    const url = new URL(value, base);
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (url.origin !== base || path.startsWith("//")) return fallback;
    return path;
  } catch {
    return fallback;
  }
}
