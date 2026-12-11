/**
 * "Make your own wallpaper": draws a text wallpaper (Bible verse, quote or
 * name) onto a canvas in the visitor's browser. Nothing is uploaded or
 * stored; the PNG is made and downloaded on the device.
 */

export type MakerMode = "verse" | "quote" | "name";

export type MakerFont = {
  id: string;
  label: string;
  family: string;
  weight: number;
  style?: "italic";
  upper?: boolean;
  /** Extra space between letters, as a share of the font size. */
  tracking?: number;
  /** Size relative to the other fonts, so each reads at a similar scale. */
  scale: number;
};

export const MAKER_FONTS: MakerFont[] = [
  { id: "elegant", label: "Elegant", family: '"Instrument Serif", Georgia, serif', weight: 400, scale: 1.18 },
  { id: "clean", label: "Clean", family: "Outfit, system-ui, sans-serif", weight: 300, scale: 1 },
  { id: "bold", label: "Bold", family: "Outfit, system-ui, sans-serif", weight: 600, upper: true, tracking: 0.02, scale: 0.9 },
  { id: "classic", label: "Classic", family: 'Georgia, "Times New Roman", serif', weight: 400, style: "italic", scale: 1 },
  { id: "typewriter", label: "Typewriter", family: '"Courier New", ui-monospace, monospace', weight: 400, scale: 0.92 },
];

export type MakerBackground =
  | { id: string; label: string; kind: "gradient"; colors: [string, string]; ink: string }
  | { id: string; label: string; kind: "photo"; src: string; ink: string };

export const MAKER_BACKGROUNDS: MakerBackground[] = [
  { id: "midnight", label: "Midnight", kind: "gradient", colors: ["#0b0b14", "#262a52"], ink: "#ffffff" },
  { id: "dusk", label: "Dusk", kind: "gradient", colors: ["#2b1b4e", "#e0708c"], ink: "#ffffff" },
  { id: "ocean", label: "Ocean", kind: "gradient", colors: ["#0f2027", "#2c5364"], ink: "#ffffff" },
  { id: "lavender", label: "Lavender", kind: "gradient", colors: ["#efe9ff", "#a998e6"], ink: "#24203a" },
  { id: "peach", label: "Peach", kind: "gradient", colors: ["#ffe3c7", "#f59aa8"], ink: "#3a2224" },
  { id: "sage", label: "Sage", kind: "gradient", colors: ["#e3eadb", "#8da383"], ink: "#1f2a1c" },
  { id: "cream", label: "Cream", kind: "gradient", colors: ["#f6f0e4", "#e9dfcb"], ink: "#2a241b" },
  { id: "black", label: "Black", kind: "gradient", colors: ["#000000", "#000000"], ink: "#f2efe8" },
  { id: "crane", label: "Crane hour", kind: "photo", src: "/wallpapers/crane-hour.jpg", ink: "#ffffff" },
  { id: "rain", label: "After rain", kind: "photo", src: "/wallpapers/after-rain-sky.jpg", ink: "#ffffff" },
  { id: "ridge", label: "Ridge", kind: "photo", src: "/wallpapers/ridge-line.jpg", ink: "#ffffff" },
  { id: "moon", label: "Paper moon", kind: "photo", src: "/wallpapers/paper-moon.jpg", ink: "#ffffff" },
];

export const MAKER_INKS = ["#ffffff", "#f3e9d2", "#e9c46a", "#1c1b22"] as const;

export type MakerPosition = "upper" | "middle" | "lower";

/** Where the text block's centre sits, as a share of the height. The lock
 * screen clock covers roughly the top third, so "upper" starts below it. */
const POSITION_Y: Record<MakerPosition, number> = { upper: 0.43, middle: 0.55, lower: 0.7 };

export type MakerScreen = { id: string; label: string; width: number; height: number };

export const MAKER_SCREENS: MakerScreen[] = [
  { id: "iphone", label: "iPhone (14 Pro–16)", width: 1179, height: 2556 },
  { id: "iphone-max", label: "iPhone Pro Max / Plus", width: 1290, height: 2796 },
  { id: "iphone-16-pro-max", label: "iPhone 16 Pro Max", width: 1320, height: 2868 },
  { id: "android", label: "Android (most phones)", width: 1080, height: 2400 },
  { id: "android-qhd", label: "Android QHD+", width: 1440, height: 3200 },
];

export type MakerDesign = {
  mode: MakerMode;
  text: string;
  reference: string;
  font: MakerFont;
  background: MakerBackground;
  ink: string;
  position: MakerPosition;
  /** 0–0.7 darkening over photo backgrounds, for readable text. */
  dim: number;
  credit: boolean;
};

/**
 * Break text into lines no wider than maxWidth. Line breaks the visitor typed
 * are kept; a single word wider than the line stays on a line of its own.
 */
export function wrapText(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = words[0]!;
    for (const word of words.slice(1)) {
      const candidate = `${line} ${word}`;
      if (measure(candidate) <= maxWidth) line = candidate;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

/**
 * The largest font size, at most `start`, at which the wrapped text fits in
 * maxHeight with no line wider than maxWidth. Never below `min`.
 */
export function fitText(opts: {
  text: string;
  start: number;
  min: number;
  maxWidth: number;
  maxHeight: number;
  lineHeight: number;
  measureAt: (line: string, size: number) => number;
}): { size: number; lines: string[] } {
  let size = opts.start;
  for (;;) {
    const lines = wrapText(opts.text, opts.maxWidth, (line) => opts.measureAt(line, size));
    const widest = Math.max(0, ...lines.map((line) => opts.measureAt(line, size)));
    const fits = lines.length * size * opts.lineHeight <= opts.maxHeight && widest <= opts.maxWidth;
    if (fits || size <= opts.min) return { size, lines };
    size = Math.max(opts.min, Math.floor(size * 0.92));
  }
}

function fontString(font: MakerFont, size: number): string {
  return `${font.style ?? "normal"} ${font.weight} ${Math.round(size)}px ${font.family}`;
}

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

function setTracking(ctx: Ctx, px: number) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`;
}

function drawCover(ctx: Ctx, image: HTMLImageElement, w: number, h: number) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const dw = image.naturalWidth * scale;
  const dh = image.naturalHeight * scale;
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** Text size per mode, as a share of the canvas width. */
const BASE_SIZE: Record<MakerMode, number> = { verse: 0.075, quote: 0.08, name: 0.17 };

/**
 * Paint the design at the canvas's own size. `photo` must already be loaded
 * when the background is a photo; without it the photo slot paints black.
 */
export function drawWallpaper(canvas: HTMLCanvasElement, design: MakerDesign, photo?: HTMLImageElement | null) {
  const ctx = canvas.getContext("2d") as Ctx | null;
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const bg = design.background;
  if (bg.kind === "gradient") {
    const gradient = ctx.createLinearGradient(0, 0, w * 0.4, h);
    gradient.addColorStop(0, bg.colors[0]);
    gradient.addColorStop(1, bg.colors[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    if (photo && photo.complete && photo.naturalWidth > 0) drawCover(ctx, photo, w, h);
    if (design.dim > 0) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.7, design.dim)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  const font = design.font;
  const raw = design.text.trim() || (design.mode === "name" ? "Your name" : "Your words here");
  const text = font.upper ? raw.toUpperCase() : raw;
  const lineHeight = design.mode === "name" ? 1.05 : 1.28;
  const start = w * BASE_SIZE[design.mode] * font.scale;
  const measureAt = (line: string, size: number) => {
    ctx.font = fontString(font, size);
    setTracking(ctx, (font.tracking ?? 0) * size);
    return ctx.measureText(line).width;
  };
  const { size, lines } = fitText({
    text,
    start,
    min: w * 0.035,
    maxWidth: w * 0.8,
    maxHeight: h * (design.mode === "name" ? 0.3 : 0.36),
    lineHeight,
    measureAt,
  });

  const reference = design.mode === "verse" ? design.reference.trim().toUpperCase() : "";
  const refSize = Math.max(w * 0.026, Math.min(w * 0.034, size * 0.45));
  const refGap = reference ? size * 0.9 : 0;
  const blockHeight = lines.length * size * lineHeight + (reference ? refGap + refSize : 0);
  let y = h * POSITION_Y[design.position] - blockHeight / 2 + size * lineHeight * 0.5;

  const lightInk = isLight(design.ink);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = design.ink;
  if (lightInk) {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = w * 0.012;
    ctx.shadowOffsetY = w * 0.002;
  }
  ctx.font = fontString(font, size);
  setTracking(ctx, (font.tracking ?? 0) * size);
  for (const line of lines) {
    ctx.fillText(line, w / 2, y);
    y += size * lineHeight;
  }

  if (reference) {
    y += refGap - size * lineHeight * 0.5 + refSize * 0.5;
    ctx.font = `500 ${Math.round(refSize)}px Outfit, system-ui, sans-serif`;
    setTracking(ctx, refSize * 0.18);
    ctx.globalAlpha = 0.85;
    ctx.fillText(reference, w / 2, y);
    ctx.globalAlpha = 1;
  }

  if (design.credit) {
    ctx.shadowColor = "transparent";
    ctx.font = `400 ${Math.round(w * 0.022)}px Outfit, system-ui, sans-serif`;
    setTracking(ctx, w * 0.002);
    ctx.globalAlpha = 0.45;
    ctx.fillText("mrwallpaper.org", w / 2, h * 0.935);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Whether a #rrggbb colour is light, so it gets a soft shadow for contrast. */
export function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const n = Number.parseInt(m[1]!, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

export const VERSE_PRESETS: Array<{ text: string; reference: string }> = [
  { text: "I can do all things through Christ which strengtheneth me.", reference: "Philippians 4:13" },
  { text: "Be still, and know that I am God.", reference: "Psalm 46:10" },
  { text: "The Lord is my shepherd; I shall not want.", reference: "Psalm 23:1" },
  { text: "Trust in the Lord with all thine heart; and lean not unto thine own understanding.", reference: "Proverbs 3:5" },
  { text: "Fear thou not; for I am with thee.", reference: "Isaiah 41:10" },
  { text: "God is love.", reference: "1 John 4:8" },
];

export const QUOTE_PRESETS: string[] = [
  "Slow progress is still progress.",
  "Do it for future you.",
  "Stay patient. Trust the process.",
  "Be the energy you want to attract.",
  "Less perfection, more authenticity.",
];

const VERSE_WORDS = /\b(bible|verse|verses|scripture|christian|jesus|christ|god|faith|psalm|prayer|gospel|church)\b/;
const QUOTE_WORDS = /\b(quote|quotes|motivation|motivational|inspirational|inspiration|affirmation|affirmations|mindset|positive)\b/;

/**
 * The maker mode a wallpaper suggests, from its category and tags: verse for
 * faith wallpapers, quote for motivational ones, null for everything else
 * (where a "make your own" prompt would be out of place).
 */
export function makerModeFor(source: { categorySlug?: string; categoryName?: string; tags?: string[] }): MakerMode | null {
  const text = [source.categorySlug ?? "", source.categoryName ?? "", ...(source.tags ?? [])]
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
  if (VERSE_WORDS.test(text)) return "verse";
  if (QUOTE_WORDS.test(text)) return "quote";
  return null;
}

export function isMakerMode(value: unknown): value is MakerMode {
  return value === "verse" || value === "quote" || value === "name";
}
