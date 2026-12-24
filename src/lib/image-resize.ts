/**
 * Resized copy of a remote image, through the host's image service.
 * Vercel: `/_vercel/image`. Cloudflare: `/cdn-cgi/image` (zone Image
 * Transformations). The target is fixed at build time (`__DEPLOY_TARGET__`).
 */
export function resizedImageUrl(url: string, width: number, quality: number): string {
  if (__DEPLOY_TARGET__ === "cloudflare") {
    return `https://mrwallpaper.org/cdn-cgi/image/width=${width},quality=${quality},format=auto/${url}`;
  }
  return `/_vercel/image?url=${encodeURIComponent(url)}&w=${width}&q=${quality}`;
}

/**
 * A smaller JPEG copy of a full-size file for download (for example a
 * phone-size banner), made by Cloudflare's image service from the CDN
 * original. Null where there is no such service or no CDN address, so the
 * caller falls back to resizing in the browser.
 */
export function resizedDownloadUrl(url: string | null | undefined, width: number): string | null {
  if (typeof __DEPLOY_TARGET__ === "undefined" || __DEPLOY_TARGET__ !== "cloudflare") return null;
  if (!url || !/^https:\/\//.test(url)) return null;
  return `https://mrwallpaper.org/cdn-cgi/image/width=${width},fit=scale-down,quality=85,format=jpeg,metadata=none/${url}`;
}
