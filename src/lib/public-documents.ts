/**
 * Public catalog documents: pages whose HTML is rendered as a guest (no session
 * is read, even if the visitor is signed in) so one copy can be cached at the
 * edge for everyone. Signed-in state (favourites) is fetched after hydration.
 *
 * Every route that sends `publicDocumentHeaders()` must match here, or a signed-in
 * visitor's favourites would be rendered into a shared cached page.
 */
const EXACT = new Set(["/", "/app", "/wallpapers", "/pfps", "/banners", "/create", "/find", "/browse"]);
const ITEM = /^\/(?:wallpaper|wallpapers|pfp|pfps|banner|banners|browse)\/[^/]+$/;

export function isPublicCatalogPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return EXACT.has(path) || ITEM.test(path);
}
