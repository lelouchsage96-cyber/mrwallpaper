/**
 * Lock screen depth effect: wallpapers with a subject mask in public/depth/.
 * The mask is white where the subject is, so the subject is drawn over the
 * clock. Test set only; the whole catalogue would get masks at upload time.
 */
const DEPTH_MASKS = new Set<string>([
  "kintsugi-statue-pointing-phone-wallpaper",
  "masked-figure-with-silver-chain",
  "mummified-figure-with-red-butterflies",
  "shadow-warrior-white-cloak",
]);

export function depthMaskFor(slug: string | null | undefined): string | null {
  return slug && DEPTH_MASKS.has(slug) ? `/depth/${slug}.png` : null;
}
