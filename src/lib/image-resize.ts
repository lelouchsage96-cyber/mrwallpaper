/**
 * Resized copy of a remote image, through the host's image service.
 * Vercel: `/_vercel/image`. Cloudflare: `/cdn-cgi/image` (zone Image
 * Transformations). The target is fixed at build time (`__DEPLOY_TARGET__`).
 */
export function resizedImageUrl(url: string, width: number, quality: number): string {
  if (__DEPLOY_TARGET__ === "cloudflare") {
    return `/cdn-cgi/image/width=${width},quality=${quality},format=auto/${url}`;
  }
  return `/_vercel/image?url=${encodeURIComponent(url)}&w=${width}&q=${quality}`;
}
