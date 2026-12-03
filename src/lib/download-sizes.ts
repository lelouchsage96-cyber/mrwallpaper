/**
 * Download resolutions for the wallpaper detail page: which sizes to offer for
 * a given original, how to name its quality, and how to crop it to fit.
 *
 * Resizing happens in the browser (see `download-sheet.tsx`), so offering a
 * size costs no server work. Nothing here ever upscales: a size is only
 * offered when the original covers it at 1:1 or better.
 *
 * Kept free of `@/` imports so it runs under
 * `node --experimental-strip-types --test` without a bundler.
 */

export type DownloadSize = {
  /** Stable id for analytics and React keys, e.g. "original" or "1179x2556". */
  id: string;
  label: string;
  /** Devices or use the size is for, shown under the label. */
  hint: string;
  width: number;
  height: number;
  original: boolean;
};

type Preset = { width: number; height: number; label: string; hint: string };

/**
 * Portrait phone screens. Ordered so the first few shown inline cover both
 * iPhone and Android; the rest are one tap away in "All sizes".
 */
const PHONE_PRESETS: Preset[] = [
  { width: 1290, height: 2796, label: "iPhone Pro Max / Plus", hint: "iPhone 14–16 Plus, 14–15 Pro Max" },
  { width: 1179, height: 2556, label: "iPhone", hint: "iPhone 14 Pro–16, 15 Pro" },
  { width: 1440, height: 3200, label: "Android QHD+", hint: "Galaxy S Ultra, Pixel Pro" },
  { width: 1080, height: 2400, label: "Android FHD+", hint: "Most Android phones" },
  { width: 1320, height: 2868, label: "iPhone 16 Pro Max", hint: "iPhone 16 Pro Max" },
  { width: 1206, height: 2622, label: "iPhone 16 Pro", hint: "iPhone 16 Pro" },
  { width: 1170, height: 2532, label: "iPhone (older)", hint: "iPhone 12–14" },
  { width: 1080, height: 1920, label: "Full HD", hint: "16:9 phones" },
];

/** Portrait tablet screens. Swapped automatically for landscape originals. */
const TABLET_PRESETS: Preset[] = [
  { width: 2064, height: 2752, label: "iPad Pro 13″", hint: "iPad Pro 13″ (M4)" },
  { width: 2048, height: 2732, label: "iPad Pro 12.9″", hint: "iPad Pro 12.9″" },
  { width: 1668, height: 2420, label: "iPad Pro 11″", hint: "iPad Pro 11″, iPad Air 11″" },
  { width: 1640, height: 2360, label: "iPad", hint: "iPad 10th gen, iPad Air" },
  { width: 1488, height: 2266, label: "iPad mini", hint: "iPad mini 6–7" },
  { width: 1600, height: 2560, label: "Android tablet", hint: "Galaxy Tab, most 16:10 tablets" },
];

/** Landscape desktop and laptop screens. */
const DESKTOP_PRESETS: Preset[] = [
  { width: 3840, height: 2160, label: "4K UHD", hint: "4K monitors and TVs" },
  { width: 3440, height: 1440, label: "Ultrawide", hint: "21:9 monitors" },
  { width: 2880, height: 1800, label: "MacBook Pro", hint: "15″–16″ Retina" },
  { width: 2560, height: 1600, label: "MacBook Air", hint: "13″ Retina, 16:10" },
  { width: 2560, height: 1440, label: "QHD", hint: "1440p monitors" },
  { width: 1920, height: 1080, label: "Full HD", hint: "1080p monitors and laptops" },
];

/**
 * Scale the original must be resized by to cover a target (CSS `cover`).
 * Above 1 means the original is too small and would be upscaled.
 */
export function coverScale(originalWidth: number, originalHeight: number, width: number, height: number): number {
  if (originalWidth <= 0 || originalHeight <= 0) return Infinity;
  return Math.max(width / originalWidth, height / originalHeight);
}

/** A rounding-level tolerance, so a 1170-wide original still offers 1179. */
const UPSCALE_TOLERANCE = 1.01;

export function fitsWithoutUpscale(
  originalWidth: number,
  originalHeight: number,
  width: number,
  height: number,
): boolean {
  return coverScale(originalWidth, originalHeight, width, height) <= UPSCALE_TOLERANCE;
}

/**
 * Centered crop of the original that matches the target's aspect ratio, in
 * source pixels. Drawing this rectangle into a `width`×`height` canvas gives
 * the fitted wallpaper.
 */
export function coverCrop(
  originalWidth: number,
  originalHeight: number,
  width: number,
  height: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const targetRatio = width / height;
  const sourceRatio = originalWidth / originalHeight;
  if (sourceRatio > targetRatio) {
    // Original is wider: trim the sides.
    const sw = Math.round(originalHeight * targetRatio);
    return { sx: Math.round((originalWidth - sw) / 2), sy: 0, sw, sh: originalHeight };
  }
  // Original is taller: trim top and bottom.
  const sh = Math.round(originalWidth / targetRatio);
  return { sx: 0, sy: Math.round((originalHeight - sh) / 2), sw: originalWidth, sh };
}

/**
 * Quality name by the short edge, so portrait and landscape read the same:
 * 2160×3840 and 3840×2160 are both 4K.
 */
export function qualityLabel(width: number, height: number): string {
  const short = Math.min(width, height);
  if (short >= 2160) return "4K";
  if (short >= 1440) return "2K";
  if (short >= 1080) return "Full HD";
  if (short >= 720) return "HD";
  return "SD";
}

const COMMON_RATIOS: Array<[number, number]> = [
  [9, 16],
  [9, 19.5],
  [9, 20],
  [9, 21],
  [10, 16],
  [3, 4],
  [2, 3],
  [1, 1],
];

/**
 * Human aspect ratio: the nearest common screen ratio within 2%, else the
 * exact reduced fraction. Portrait reads "9:16", landscape "16:9".
 */
export function aspectLabel(width: number, height: number): string {
  if (width <= 0 || height <= 0) return "";
  const landscape = width > height;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  const ratio = short / long;
  for (const [a, b] of COMMON_RATIOS) {
    if (Math.abs(a / b - ratio) / (a / b) <= 0.02) {
      return landscape ? `${b}:${a}` : `${a}:${b}`;
    }
  }
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const d = gcd(width, height);
  return `${width / d}:${height / d}`;
}

function presetsFor(deviceType: string, landscape: boolean): Preset[] {
  if (landscape) {
    // Landscape tablets and desktops share screens; offer both families.
    const tablet = TABLET_PRESETS.map((p) => ({ ...p, width: p.height, height: p.width }));
    return deviceType === "tablet" ? [...tablet, ...DESKTOP_PRESETS] : [...DESKTOP_PRESETS, ...tablet];
  }
  if (deviceType === "tablet") return TABLET_PRESETS;
  if (deviceType === "both") return [...PHONE_PRESETS, ...TABLET_PRESETS];
  return PHONE_PRESETS;
}

/**
 * Sizes to offer for one wallpaper: the original first, then every preset
 * the original can fill without upscaling. Presets equal to the original are
 * dropped, and at most `limit` presets are returned.
 */
export function downloadSizes(opts: {
  width: number;
  height: number;
  deviceType: string;
  limit?: number;
}): DownloadSize[] {
  const { width, height, deviceType } = opts;
  const original: DownloadSize = {
    id: "original",
    label: `Original ${qualityLabel(width, height)}`,
    hint: "Full resolution, as uploaded",
    width,
    height,
    original: true,
  };
  if (!(width > 0 && height > 0)) return [original];

  const seen = new Set([`${width}x${height}`]);
  const presets = presetsFor(deviceType, width > height)
    .filter((preset) => fitsWithoutUpscale(width, height, preset.width, preset.height))
    .filter((preset) => {
      const key = `${preset.width}x${preset.height}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, opts.limit ?? 8)
    .map(
      (preset): DownloadSize => ({
        id: `${preset.width}x${preset.height}`,
        label: preset.label,
        hint: preset.hint,
        width: preset.width,
        height: preset.height,
        original: false,
      }),
    );
  return [original, ...presets];
}

/**
 * A size that fills this device's screen exactly, from the screen size in CSS
 * pixels and the device pixel ratio. Returns null when the original is too
 * small, when the screen's orientation does not match the wallpaper's, or
 * when the result would equal the original.
 */
export function screenFitSize(opts: {
  width: number;
  height: number;
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
}): DownloadSize | null {
  const ratio = opts.pixelRatio > 0 ? opts.pixelRatio : 1;
  // Screens report their current orientation; wallpapers are judged upright.
  const shortCss = Math.min(opts.screenWidth, opts.screenHeight);
  const longCss = Math.max(opts.screenWidth, opts.screenHeight);
  if (!(shortCss > 0)) return null;
  const landscape = opts.width > opts.height;
  const short = Math.round(shortCss * ratio);
  const long = Math.round(longCss * ratio);
  const width = landscape ? long : short;
  const height = landscape ? short : long;
  if (!fitsWithoutUpscale(opts.width, opts.height, width, height)) return null;
  if (width === opts.width && height === opts.height) return null;
  return {
    id: `screen-${width}x${height}`,
    label: "Fit my screen",
    hint: "Cropped and sized for this device",
    width,
    height,
    original: false,
  };
}

/** `ocean-glow.jpg` + 1179×2556 → `ocean-glow-1179x2556.jpg`. */
export function sizedFilename(filename: string, size: Pick<DownloadSize, "width" | "height" | "original">): string {
  if (size.original) return filename;
  const dot = filename.lastIndexOf(".");
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  return `${stem}-${size.width}x${size.height}.jpg`;
}
