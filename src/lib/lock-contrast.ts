/**
 * How well white text on the lock screen can be read over a wallpaper. Reads a
 * few pixels of a loaded picture.
 */
export type LockContrast = { date: boolean; clock: boolean };

/** Share of the phone screen (x, y, width, height) that each part covers. */
const DATE_AREA = [0.33, 0.102, 0.34, 0.028] as const;
const CLOCK_AREA = [0.15, 0.157, 0.7, 0.291] as const;
const SCREEN_RATIO = 1290 / 2796;

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Contrast of white against the average of some RGBA pixels: 1 (white) to 21 (black). */
export function whiteContrast(pixels: ArrayLike<number>): number {
  let r = 0;
  let g = 0;
  let b = 0;
  const count = Math.max(1, Math.floor(pixels.length / 4));
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    r += pixels[i];
    g += pixels[i + 1];
    b += pixels[i + 2];
  }
  const [lr, lg, lb] = [r, g, b].map((sum) => linear(sum / count / 255));
  return 1.05 / (0.2126 * lr + 0.7152 * lg + 0.0722 * lb + 0.05);
}

/** Where an area of the phone screen lies in a picture that fills the screen (object-fit: cover). */
export function areaInPicture(width: number, height: number, [x, y, w, h]: readonly [number, number, number, number]): [number, number, number, number] {
  const wide = width / height > SCREEN_RATIO;
  const shownW = wide ? height * SCREEN_RATIO : width;
  const shownH = wide ? height : width / SCREEN_RATIO;
  return [(width - shownW) / 2 + x * shownW, (height - shownH) / 2 + y * shownH, w * shownW, h * shownH];
}

/** Which parts lie on a wallpaper too pale for white. Null when the picture can't be read. */
export function readLockContrast(img: HTMLImageElement): LockContrast | null {
  const { naturalWidth: width, naturalHeight: height } = img;
  if (!width || !height) return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 4;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const contrast = (area: typeof DATE_AREA | typeof CLOCK_AREA) => {
      ctx.drawImage(img, ...areaInPicture(width, height, area), 0, 0, 8, 4);
      return whiteContrast(ctx.getImageData(0, 0, 8, 4).data);
    };
    return { date: contrast(DATE_AREA) < 1.7, clock: contrast(CLOCK_AREA) < 1.4 };
  } catch {
    // A picture from another address can't be read. White stays.
    return null;
  }
}

/** Loads a picture once the page has finished and the browser has nothing better to do. */
export function loadWhenIdle(src: string, onLoad: (img: HTMLImageElement) => void): void {
  const load = () => {
    const img = new Image();
    img.decoding = "async";
    img.fetchPriority = "low";
    img.onload = () => onLoad(img);
    img.src = src;
  };
  const whenIdle = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(load, { timeout: 2000 });
    else window.setTimeout(load, 200);
  };
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}
