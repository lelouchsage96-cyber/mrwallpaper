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

function cdnWebp(url: string, width: number, quality = 75): string | null {
  if (typeof __DEPLOY_TARGET__ === "undefined" || __DEPLOY_TARGET__ !== "cloudflare") return null;
  if (!CDN_IMAGE.test(url)) return null;
  return `/cdn-cgi/image/width=${width},quality=${quality},format=auto/${url}`;
}

export function cardSource(wallpaper: Card): string {
  const url = wallpaper.thumbnailUrl;
  if (url && isLegacyOriginal(url)) return optimizedImage(url, 480, 75);
  return (url && cdnWebp(url, 480)) || url;
}

/** A card shows the 720 to 960 px copy much smaller than it is, so strong
 * compression doesn't show there and halves its weight. */
const CARD_QUALITY = 40;

/** The card-sized sharp copy of a CDN thumb. Any other address comes back unchanged. */
export function sharpThumb(url: string): string {
  if (!url || !CDN_THUMB.test(url)) return url;
  return cdnWebp(url.replace("/thumbs/", "/previews/"), SHARP_GRID_WIDTH, CARD_QUALITY) || url;
}

/**
 * The grid's copy of a wallpaper, when it has one on this site's own address,
 * where a page may read its pixels (`/media/` addresses lead to the CDN). It is
 * the same file the grids show, so often already in the browser's cache.
 */
export function readableCopy(thumbnailUrl: string): string | undefined {
  const copy = sharpThumb(thumbnailUrl);
  return copy.startsWith("/cdn-cgi/image/") ? copy : undefined;
}

/**
 * The picture for a grid card. CDN thumbs are 480 px on the long edge, so a
 * phone wallpaper's is only about 270 px wide and looks soft in a card on any
 * sharp screen. Cards use the wider preview copy instead. It has the same
 * width as the one on the wallpaper's own page, and Cloudflare doesn't count
 * quality as a separate size, so it adds nothing to the monthly allowance.
 * Originals (about 70 items) are resized to a true 480 and offer a larger copy.
 */
export function gridImage(card: Card, largeWidth = 1080): { src: string; srcSet?: string } {
  const source = cardSource(card);
  const thumb = card.thumbnailUrl;
  if (thumb && CDN_THUMB.test(thumb)) return { src: sharpThumb(thumb) };
  const sharp = highQualityPreview(card, source, largeWidth);
  return sharp ? { src: source, srcSet: `${source} 480w, ${sharp} ${largeWidth}w` } : { src: source };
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
