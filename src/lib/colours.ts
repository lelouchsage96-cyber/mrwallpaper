/**
 * Colour browsing. Wallpapers carry no stored colour data, so a colour opens
 * the ranked search for its word, which already matches titles, tags, alt text
 * and descriptions ("black", "blue", ...). The swatch hex is only for display.
 *
 * The palette helpers below run in the browser: they read a small copy of an
 * image that is already on screen, so they cost the server nothing.
 */
export type Colour = { id: string; label: string; hex: string; query: string };

export const COLOURS: Colour[] = [
  { id: "black", label: "Black", hex: "#0b0b0f", query: "black" },
  { id: "white", label: "White", hex: "#f5f5f7", query: "white" },
  { id: "red", label: "Red", hex: "#e0313a", query: "red" },
  { id: "pink", label: "Pink", hex: "#f472b6", query: "pink" },
  { id: "orange", label: "Orange", hex: "#f97316", query: "orange" },
  { id: "yellow", label: "Yellow", hex: "#facc15", query: "yellow" },
  { id: "gold", label: "Gold", hex: "#d4a72c", query: "gold" },
  { id: "green", label: "Green", hex: "#22a55a", query: "green" },
  { id: "blue", label: "Blue", hex: "#2f6bff", query: "blue" },
  { id: "purple", label: "Purple", hex: "#8b5cf6", query: "purple" },
  { id: "brown", label: "Brown", hex: "#8a5a3b", query: "brown" },
  { id: "silver", label: "Silver", hex: "#b8bcc6", query: "silver" },
];

/**
 * Colours offered on TikTok banners: the ones with at least a few matching
 * banners (checked Dec 20, 2026: black 52, white 30, purple 24, blue, pink
 * and red 12 each; the rest 0 to 2).
 */
export const BANNER_COLOURS: Colour[] = ["black", "white", "purple", "blue", "pink", "red"]
  .map((id) => COLOURS.find((colour) => colour.id === id))
  .filter((colour): colour is Colour => Boolean(colour));

/** The colour whose search word is exactly this query, if any. */
export function colourForQuery(q: string | undefined | null): Colour | undefined {
  const value = (q ?? "").trim().toLowerCase();
  return value ? COLOURS.find((c) => c.query === value) : undefined;
}

type Rgb = [number, number, number];

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

/**
 * Nearest named colour for a pixel colour, by hue and lightness, so a tap on a
 * palette dot opens a search that means something ("blue", not "#2a3f7c").
 */
export function nearestColour(rgb: Rgb): Colour {
  const [h, s, l] = rgbToHsl(rgb);
  const byId = (id: string) => COLOURS.find((c) => c.id === id)!;
  if (l < 0.16) return byId("black");
  if (l > 0.88 && s < 0.5) return byId("white");
  if (s < 0.14) return l < 0.45 ? byId("black") : l > 0.75 ? byId("white") : byId("silver");
  if (h >= 10 && h < 45 && l < 0.42 && s < 0.75) return byId("brown");
  if (h < 12 || h >= 345) return l > 0.68 ? byId("pink") : byId("red");
  if (h < 40) return byId("orange");
  if (h < 52) return s < 0.75 && l < 0.55 ? byId("gold") : byId("yellow");
  if (h < 68) return byId("yellow");
  if (h < 170) return byId("green");
  if (h < 255) return byId("blue");
  if (h < 300) return byId("purple");
  return byId("pink");
}

export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Main colours of an image from its pixel data (RGBA, as a canvas returns it):
 * pixels are grouped into coarse colour buckets, then the biggest buckets that
 * look clearly different from each other are kept.
 */
export function extractPalette(data: Uint8ClampedArray, max = 5): Rgb[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.n += 1;
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
    } else {
      buckets.set(key, { n: 1, r, g, b });
    }
  }
  const ranked = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .map((x) => [Math.round(x.r / x.n), Math.round(x.g / x.n), Math.round(x.b / x.n)] as Rgb);
  const picked: Rgb[] = [];
  for (const colour of ranked) {
    const distinct = picked.every(
      (p) => Math.abs(p[0] - colour[0]) + Math.abs(p[1] - colour[1]) + Math.abs(p[2] - colour[2]) > 90,
    );
    if (distinct) picked.push(colour);
    if (picked.length >= max) break;
  }
  return picked;
}
