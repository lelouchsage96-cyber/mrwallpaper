import type { WallpaperCard as Card } from "@/lib/types";
import { resizedImageUrl } from "@/lib/image-resize";

function isLegacyOriginal(url: string): boolean {
  try {
    return /\/originals\//i.test(new URL(url, "https://mrwallpaper.org").pathname);
  } catch {
    return false;
  }
}

function optimizedImage(url: string, width: number, quality: 75 | 85): string {
  return resizedImageUrl(url, width, quality);
}

const CDN_THUMB = /^https:\/\/cdn\.mrwallpaper\.org\/thumbs\/[^?#]+\.(?:jpe?g|png)$/i;

/** Width of the sharp grid image. One width for every grid keeps the number
 * of distinct resized images (Cloudflare's free allowance is 5,000 a month)
 * at about two per item. */
export const SHARP_GRID_WIDTH = 960;

/**
 * Grid images from the CDN, re-encoded by Cloudflare as WebP or AVIF for
 * browsers that take them (format=auto), at a fixed width. Elsewhere (Vercel,
 * local) the plain JPEG is used.
 */
const CDN_IMAGE = /^https:\/\/cdn\.mrwallpaper\.org\/(?:thumbs|previews)\/[^?#]+\.(?:jpe?g|png)$/i;

function cdnWebp(url: string, width: number): string | null {
  if (typeof __DEPLOY_TARGET__ === "undefined" || __DEPLOY_TARGET__ !== "cloudflare") return null;
  if (!CDN_IMAGE.test(url)) return null;
  return `/cdn-cgi/image/width=${width},quality=75,format=auto/${url}`;
}

export function cardSource(wallpaper: Card): string {
  const url = wallpaper.thumbnailUrl;
  if (url && isLegacyOriginal(url)) return optimizedImage(url, 480, 75);
  return (url && cdnWebp(url, 480)) || url;
}

export function highQualityPreview(wallpaper: Card, source: string, width: number): string | null {
  const original = wallpaper.thumbnailUrl;
  if (original && isLegacyOriginal(original)) return optimizedImage(original, width, 85);
  // CDN thumbs have a same-named preview beside them (checked for all 1,554).
  if (original && CDN_THUMB.test(original)) {
    const sharp = cdnWebp(original.replace("/thumbs/", "/previews/"), SHARP_GRID_WIDTH);
    if (sharp) return sharp;
  }
  if (!source) return null;

  let path = source;
  try {
    path = new URL(source, "https://mrwallpaper.org").pathname;
  } catch {
    // Relative paths are already usable below.
  }

  const publicMediaThumb = path.match(/\/media\/(.+)-thumb\.(?:jpe?g|png|webp)$/i);
  if (publicMediaThumb) return `/media/${publicMediaThumb[1]}-preview.jpg`;

  if (path.startsWith("/api/media/") && /-thumb(?:\.|$)/i.test(path)) {
    return path.replace(/-thumb(?=\.|$)/i, "-prev");
  }

  const r2Thumb = path.match(/\/thumbs\/(.+?)-[a-f0-9]{8,}\.(?:jpe?g|png|webp)$/i);
  if (r2Thumb) return `/media/${wallpaper.slug || wallpaper.id}-preview.jpg`;

  const bundledThumb = path.match(/\/wallpapers\/thumbs\/([^/.]+)\.(?:jpe?g|png|webp)$/i);
  if (bundledThumb) return `/wallpapers/${bundledThumb[1]}.jpg`;

  return null;
}

/**
 * Banner page picture as WebP or AVIF where the browser takes it: 960 wide
 * (the same copy the grids already use, so no extra resize) and 1280 wide for
 * sharp phone screens. Null off Cloudflare, where the plain preview is used.
 */
export function bannerHeroSrcSet(previewUrl: string, previewWidth: number): string | null {
  const small = cdnWebp(previewUrl, SHARP_GRID_WIDTH);
  if (!small) return null;
  if (previewWidth > 0 && previewWidth <= SHARP_GRID_WIDTH) return null;
  const large = cdnWebp(previewUrl, 1280);
  return `${small} ${SHARP_GRID_WIDTH}w, ${large} 1280w`;
}

/**
 * The large picture on a wallpaper, PFP or banner page. CDN previews come as
 * WebP or AVIF at 960 wide, the same copy the grids use. About 70 items have
 * no preview of their own and point at the full original (up to 12 MB); those
 * get a resized copy instead. Elsewhere the preview is used as it is.
 */
export function itemHeroImage(previewUrl: string, width: 960 | 1080 = SHARP_GRID_WIDTH): string {
  if (!previewUrl) return previewUrl;
  if (isLegacyOriginal(previewUrl)) {
    if (typeof __DEPLOY_TARGET__ === "undefined" || __DEPLOY_TARGET__ !== "cloudflare") return previewUrl;
    return optimizedImage(previewUrl, width, 85);
  }
  return cdnWebp(previewUrl, SHARP_GRID_WIDTH) || previewUrl;
}

/** Like itemHeroImage, but keeps large previews as they are (landscape
 * wallpapers shown on a laptop) and only swaps a full original for a resized copy. */
export function originalSafeImage(previewUrl: string): string {
  if (!previewUrl || !isLegacyOriginal(previewUrl)) return previewUrl;
  if (typeof __DEPLOY_TARGET__ === "undefined" || __DEPLOY_TARGET__ !== "cloudflare") return previewUrl;
  return optimizedImage(previewUrl, 2048, 85);
}

/** onError for a small resized picture: switch once to the plain thumbnail. */
export function fallBackToThumbnail(img: HTMLImageElement, thumbnailUrl: string): void {
  if (thumbnailUrl && img.getAttribute("src") !== thumbnailUrl) img.src = thumbnailUrl;
}
