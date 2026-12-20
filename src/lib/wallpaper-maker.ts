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
  /** Loaded from MAKER_FONTS_HREF rather than the site-wide stylesheet. */
  web?: boolean;
};

export const MAKER_FONTS: MakerFont[] = [
  { id: "elegant", label: "Elegant", family: '"Instrument Serif", Georgia, serif', weight: 400, scale: 1.18 },
  { id: "clean", label: "Clean", family: "Outfit, system-ui, sans-serif", weight: 300, scale: 1 },
  { id: "bold", label: "Bold", family: "Outfit, system-ui, sans-serif", weight: 600, upper: true, tracking: 0.02, scale: 0.9 },
  { id: "classic", label: "Classic", family: 'Georgia, "Times New Roman", serif', weight: 400, style: "italic", scale: 1 },
  { id: "typewriter", label: "Typewriter", family: '"Courier New", ui-monospace, monospace', weight: 400, scale: 0.92 },
  { id: "script", label: "Script", family: '"Dancing Script", cursive', weight: 600, scale: 1.2, web: true },
  { id: "handwritten", label: "Handwritten", family: "Caveat, cursive", weight: 500, scale: 1.3, web: true },
  { id: "luxe", label: "Luxe", family: '"Playfair Display", Georgia, serif', weight: 500, style: "italic", scale: 1.02, web: true },
  { id: "chunky", label: "Chunky", family: '"Archivo Black", Impact, sans-serif', weight: 400, upper: true, tracking: 0.01, scale: 0.84, web: true },
];

/** The Google Fonts stylesheet for the maker's extra fonts. Only the maker
 * page loads it, so other pages stay as light as before. */
export const MAKER_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Caveat:wght@500&family=Dancing+Script:wght@600&family=Playfair+Display:ital,wght@1,500&display=swap";

export type MakerBackground =
  | { id: string; label: string; kind: "gradient"; colors: [string, string] | [string, string, string]; ink: string }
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
  { id: "sunset", label: "Sunset", kind: "gradient", colors: ["#2d1b4e", "#c0477a", "#f7a64a"], ink: "#ffffff" },
  { id: "aurora", label: "Aurora", kind: "gradient", colors: ["#06141f", "#0f5e5a", "#7be0a6"], ink: "#ffffff" },
  { id: "rose", label: "Rose", kind: "gradient", colors: ["#fff0f3", "#f6b8c8"], ink: "#4a1f2b" },
  { id: "forest", label: "Forest", kind: "gradient", colors: ["#0d1f16", "#2f5d43"], ink: "#f3efe2" },
  { id: "gold", label: "Gold", kind: "gradient", colors: ["#1a140a", "#6b4f1d", "#d9b45a"], ink: "#fff8e6" },
  { id: "sky", label: "Sky", kind: "gradient", colors: ["#dff1ff", "#8cc3f0"], ink: "#132a40" },
  { id: "cherry", label: "Cherry", kind: "gradient", colors: ["#2a0508", "#8c1c2b"], ink: "#ffeaea" },
  { id: "mint", label: "Mint", kind: "gradient", colors: ["#eafaf3", "#a7e3c9"], ink: "#123326" },
  { id: "crane", label: "Crane hour", kind: "photo", src: "/wallpapers/crane-hour.jpg", ink: "#ffffff" },
  { id: "rain", label: "After rain", kind: "photo", src: "/wallpapers/after-rain-sky.jpg", ink: "#ffffff" },
  { id: "ridge", label: "Ridge", kind: "photo", src: "/wallpapers/ridge-line.jpg", ink: "#ffffff" },
  { id: "moon", label: "Paper moon", kind: "photo", src: "/wallpapers/paper-moon.jpg", ink: "#ffffff" },
];

export const MAKER_INKS = ["#ffffff", "#f3e9d2", "#e9c46a", "#f4a7b9", "#a9d6f5", "#1c1b22"] as const;

/** A two-colour gradient the visitor picks themselves. */
export const CUSTOM_BACKGROUND_ID = "custom";

export function customBackground(from: string, to: string): MakerBackground {
  return { id: CUSTOM_BACKGROUND_ID, label: "Your colours", kind: "gradient", colors: [from, to], ink: isLight(mixHex(from, to)) ? "#1c1b22" : "#ffffff" };
}

/** The average of two #rrggbb colours. */
export function mixHex(a: string, b: string): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return "#808080";
  return toHex(pa.map((v, i) => Math.round((v + pb[i]!) / 2)) as [number, number, number]);
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export type MakerAlign = "center" | "left";

/** How the text sits on the background: bare, or on a soft rounded card. */
export type MakerTextStyle = "plain" | "card" | "outline" | "chrome" | "glow";

export type MakerPosition = "upper" | "middle" | "lower";

/** Where the text block's centre sits, as a share of the height. The lock
 * screen clock covers roughly the top third, so "upper" starts below it. */
const POSITION_Y: Record<MakerPosition, number> = { upper: 0.43, middle: 0.55, lower: 0.7 };

export type MakerScreen = { id: string; label: string; width: number; height: number };

/** What the maker is making: a phone wallpaper, a TikTok banner or a PFP. */
export type MakerFormat = "phone" | "banner" | "pfp";

export function isMakerFormat(value: unknown): value is MakerFormat {
  return value === "phone" || value === "banner" || value === "pfp";
}

/** Fixed output sizes for the non-phone formats. The banner matches the
 * site's TikTok banners, and its 3-tile cut uses the same guide. */
export const MAKER_FORMAT_SCREENS: Record<Exclude<MakerFormat, "phone">, MakerScreen> = {
  banner: { id: "tiktok-banner", label: "TikTok banner", width: 3240, height: 1920 },
  pfp: { id: "pfp", label: "Profile picture", width: 1080, height: 1080 },
};

export const MAKER_SCREENS: MakerScreen[] = [
  { id: "iphone", label: "iPhone (14 Pro–16)", width: 1179, height: 2556 },
  { id: "iphone-max", label: "iPhone Pro Max / Plus", width: 1290, height: 2796 },
  { id: "iphone-16-pro-max", label: "iPhone 16 Pro Max", width: 1320, height: 2868 },
  { id: "android", label: "Android (most phones)", width: 1080, height: 2400 },
  { id: "android-qhd", label: "Android QHD+", width: 1440, height: 3200 },
];

/**
 * Where the small mrwallpaper.org credit goes. Phones: near the bottom.
 * Banners: just inside the bottom of the 3-tile strip, so the pinned-post
 * version keeps it too. Square PFPs: low but inside the round crop.
 */
export function creditSpot(w: number, h: number): { y: number; size: number } {
  if (w > h) {
    let tileW = Math.floor(w / 3);
    let tileH = Math.round((tileW * 4) / 3);
    if (tileH > h) {
      tileH = h;
      tileW = Math.floor((tileH * 3) / 4);
    }
    const stripBottom = (h - tileH) / 2 + tileH;
    const size = h * 0.034;
    return { y: stripBottom - size * 1.6, size };
  }
  if (w === h) return { y: h * 0.885, size: w * 0.03 };
  return { y: h * 0.935, size: w * 0.022 };
}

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
  /** Text size against the automatic size: 0.7–1.4. Defaults to 1. */
  size?: number;
  align?: MakerAlign;
  textStyle?: MakerTextStyle;
  /** Where the visitor dragged the text: the centre of the text block, as a
   * share of the width and height. Null keeps the Upper/Middle/Lower spot. */
  place?: MakerPlace | null;
  /** 0–1 softening of photo backgrounds, so text reads on a busy picture. */
  blur?: number;
};

export type MakerPlace = { x: number; y: number };

/** The text block's box on the wallpaper, each value a share of the width or
 * height, so the page can put a drag handle over it. */
export type MakerTextBox = { x: number; y: number; w: number; h: number };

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

const canvasFilter = typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;

/**
 * The photo, softened. Browsers with canvas filters get a true blur; the rest
 * get the same look by drawing the photo small and stretching it back up.
 * The photo is drawn a little larger than the canvas so the edges don't fade.
 */
function drawBlurredCover(ctx: Ctx, image: HTMLImageElement, w: number, h: number, amount: number) {
  const radius = amount * w * 0.03;
  if (canvasFilter) {
    ctx.save();
    ctx.filter = `blur(${radius.toFixed(1)}px)`;
    const pad = radius * 2;
    ctx.translate(-pad, -pad);
    drawCover(ctx, image, w + pad * 2, h + pad * 2);
    ctx.restore();
    return;
  }
  const shrink = 1 / (1 + amount * 14);
  const small = document.createElement("canvas");
  small.width = Math.max(4, Math.round(w * shrink));
  small.height = Math.max(4, Math.round(h * shrink));
  const sctx = small.getContext("2d");
  if (!sctx) {
    drawCover(ctx, image, w, h);
    return;
  }
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = "high";
  drawCover(sctx as Ctx, image, small.width, small.height);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, w, h);
  ctx.restore();
}

/** Text size per mode, as a share of the canvas width. */
const BASE_SIZE: Record<MakerMode, number> = { verse: 0.075, quote: 0.08, name: 0.17 };

/**
 * Paint the design at the canvas's own size. `photo` must already be loaded
 * when the background is a photo; without it the photo slot paints black.
 */
export function drawWallpaper(
  canvas: HTMLCanvasElement,
  design: MakerDesign,
  photo?: HTMLImageElement | null,
): MakerTextBox | null {
  const ctx = canvas.getContext("2d") as Ctx | null;
  if (!ctx) return null;
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const bg = design.background;
  if (bg.kind === "gradient") {
    const gradient = ctx.createLinearGradient(0, 0, w * 0.4, h);
    bg.colors.forEach((color, i) => gradient.addColorStop(i / (bg.colors.length - 1), color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    if (photo && photo.complete && photo.naturalWidth > 0) {
      const blur = Math.min(1, Math.max(0, design.blur ?? 0));
      if (blur > 0) drawBlurredCover(ctx, photo, w, h, blur);
      else drawCover(ctx, photo, w, h);
    }
    if (design.dim > 0) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.7, design.dim)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  const font = design.font;
  const raw = design.text.trim() || (design.mode === "name" ? "Your name" : "Your words here");
  const text = font.upper ? raw.toUpperCase() : raw;
  const lineHeight = design.mode === "name" ? 1.05 : 1.28;
  const sizeScale = clamp(design.size ?? 1, 0.7, 1.4);
  const start = w * BASE_SIZE[design.mode] * font.scale * sizeScale;
  const align = design.align ?? "center";
  const textStyle = design.textStyle ?? "plain";
  const maxWidth = w * (textStyle === "card" ? 0.7 : 0.8);
  const measureAt = (line: string, size: number) => {
    ctx.font = fontString(font, size);
    setTracking(ctx, (font.tracking ?? 0) * size);
    return ctx.measureText(line).width;
  };
  const { size, lines } = fitText({
    text,
    start,
    min: w * 0.035,
    maxWidth,
    maxHeight: h * (design.mode === "name" ? 0.3 : 0.36) * Math.max(1, sizeScale),
    lineHeight,
    measureAt,
  });

  const reference = design.mode === "verse" ? design.reference.trim().toUpperCase() : "";
  const refSize = Math.max(w * 0.026, Math.min(w * 0.034, size * 0.45));
  const refGap = reference ? size * 0.9 : 0;
  const blockHeight = lines.length * size * lineHeight + (reference ? refGap + refSize : 0);
  const widest = Math.max(...lines.map((line) => measureAt(line, size)), reference ? w * 0.3 : 0);
  const padX = w * 0.07;
  const padY = size * 0.9;
  const isCard = textStyle === "card";

  // Centre of the text block. A dragged spot is kept fully on the wallpaper.
  let centerX = w / 2;
  let centerY = h * POSITION_Y[design.position];
  const place = design.place;
  if (place && Number.isFinite(place.x) && Number.isFinite(place.y)) {
    const boxW = Math.min(w, widest + (isCard ? padX * 2 : 0));
    const boxH = blockHeight + (isCard ? padY * 2 : 0);
    const mx = w * 0.04;
    const my = h * 0.04;
    centerX = boxW + mx * 2 >= w ? w / 2 : clampRange(place.x * w, boxW / 2 + mx, w - boxW / 2 - mx);
    centerY = boxH + my * 2 >= h ? h / 2 : clampRange(place.y * h, boxH / 2 + my, h - boxH / 2 - my);
  }
  let y = centerY - blockHeight / 2 + size * lineHeight * 0.5;

  const lightInk = isLight(design.ink);
  const x = place ? (align === "left" ? centerX - widest / 2 : centerX) : align === "left" ? (w - maxWidth) / 2 : w / 2;
  const textLeft = align === "left" ? x : x - widest / 2;

  if (isCard) {
    const cardW = Math.min(w * 0.9, (align === "left" && !place ? maxWidth : widest) + padX * 2);
    const cardX = align === "left" ? x - padX : centerX - cardW / 2;
    const top = centerY - blockHeight / 2 - padY;
    ctx.fillStyle = lightInk ? "rgba(10,10,16,0.42)" : "rgba(255,255,255,0.62)";
    roundRect(ctx, cardX, top, cardW, blockHeight + padY * 2, w * 0.05);
    ctx.fill();
  }

  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = design.ink;
  if (textStyle === "outline") {
    ctx.strokeStyle = lightInk ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.7)";
    ctx.lineWidth = Math.max(2, size * 0.1);
    ctx.lineJoin = "round";
  }
  if (lightInk && textStyle === "plain") {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = w * 0.012;
    ctx.shadowOffsetY = w * 0.002;
  }
  ctx.font = fontString(font, size);
  setTracking(ctx, (font.tracking ?? 0) * size);
  for (const line of lines) {
    if (textStyle === "chrome") drawChromeLine(ctx, line, x, y, size);
    else if (textStyle === "glow") drawGlowLine(ctx, line, x, y, size, design.ink);
    else {
      if (textStyle === "outline") ctx.strokeText(line, x, y);
      ctx.fillText(line, x, y);
    }
    y += size * lineHeight;
  }
  if (textStyle === "chrome") {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = w * 0.01;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = "#e4e0f0";
  } else if (textStyle === "glow") {
    ctx.shadowColor = "rgba(168,85,247,0.9)";
    ctx.shadowBlur = size * 0.3;
  }

  if (reference) {
    y += refGap - size * lineHeight * 0.5 + refSize * 0.5;
    ctx.font = `500 ${Math.round(refSize)}px Outfit, system-ui, sans-serif`;
    setTracking(ctx, refSize * 0.18);
    ctx.globalAlpha = 0.85;
    ctx.fillText(reference, x, y);
    ctx.globalAlpha = 1;
  }

  if (design.credit) {
    const spot = creditSpot(w, h);
    ctx.shadowColor = "transparent";
    ctx.textAlign = "center";
    ctx.font = `400 ${Math.round(spot.size)}px Outfit, system-ui, sans-serif`;
    setTracking(ctx, spot.size * 0.09);
    ctx.globalAlpha = 0.45;
    ctx.fillText("mrwallpaper.org", w / 2, spot.y);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  return {
    x: textLeft / w,
    y: (centerY - blockHeight / 2) / h,
    w: widest / w,
    h: blockHeight / h,
  };
}

/** Polished silver letters with a faint violet tint, like the site's logo. */
function drawChromeLine(ctx: Ctx, line: string, x: number, y: number, size: number) {
  const top = y - size * 0.46;
  const bottom = y + size * 0.4;
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.38, "#d9d2f0");
  gradient.addColorStop(0.47, "#544a78");
  gradient.addColorStop(0.55, "#9c90c4");
  gradient.addColorStop(0.8, "#f7f4ff");
  gradient.addColorStop(1, "#b3a6dc");
  ctx.save();
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(140,80,255,0.45)";
  ctx.shadowBlur = size * 0.25;
  ctx.strokeStyle = "rgba(30,18,60,0.7)";
  ctx.lineWidth = Math.max(1.5, size * 0.06);
  ctx.strokeText(line, x, y);
  ctx.shadowColor = "transparent";
  ctx.fillStyle = gradient;
  ctx.fillText(line, x, y);
  ctx.restore();
}

/** Text with a soft purple halo, in the colour picked for the text. */
function drawGlowLine(ctx: Ctx, line: string, x: number, y: number, size: number, ink: string) {
  ctx.save();
  ctx.fillStyle = ink;
  ctx.shadowColor = "rgba(168,85,247,0.95)";
  ctx.shadowBlur = size * 0.55;
  ctx.fillText(line, x, y);
  ctx.shadowColor = "rgba(196,140,255,0.9)";
  ctx.shadowBlur = size * 0.18;
  ctx.fillText(line, x, y);
  ctx.restore();
}

function clampRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : 1));
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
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
  { text: "For I know the thoughts that I think toward you, saith the Lord, thoughts of peace, and not of evil, to give you an expected end.", reference: "Jeremiah 29:11" },
  { text: "The joy of the Lord is your strength.", reference: "Nehemiah 8:10" },
  { text: "Let all that you do be done with love.", reference: "1 Corinthians 16:14" },
  { text: "This is the day which the Lord hath made; we will rejoice and be glad in it.", reference: "Psalm 118:24" },
];

export const QUOTE_PRESETS: string[] = [
  "Slow progress is still progress.",
  "Do it for future you.",
  "Stay patient. Trust the process.",
  "Be the energy you want to attract.",
  "Less perfection, more authenticity.",
  "You are allowed to rest.",
  "Small steps every day.",
  "Main character energy.",
  "Protect your peace.",
  "Good things take time.",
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

/**
 * Everything needed to reopen a design, for share links. An uploaded photo
 * never leaves the device, so a design on one is shared with its text and
 * style on the default background.
 */
export type MakerShareState = {
  mode: MakerMode;
  text: string;
  reference: string;
  fontId: string;
  backgroundId: string;
  /** Only with the custom background. */
  colors?: [string, string];
  /** Null means the background's own text colour. */
  ink: string | null;
  position: MakerPosition;
  dim: number;
  size: number;
  align: MakerAlign;
  textStyle: MakerTextStyle;
  credit: boolean;
  /** Dragged text spot; null for the Upper/Middle/Lower spot. */
  place?: MakerPlace | null;
  /** Photo softening, 0–1. */
  blur?: number;
};

const HEX = /^#[0-9a-f]{6}$/i;
const POSITIONS: MakerPosition[] = ["upper", "middle", "lower"];
const TEXT_STYLES: MakerTextStyle[] = ["plain", "card", "outline", "chrome", "glow"];
const TEXT_LIMIT: Record<MakerMode, number> = { verse: 240, quote: 200, name: 24 };

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** A short, URL-safe code for a design, used as `/create?d=<code>`. */
export function encodeDesign(state: MakerShareState): string {
  const compact: Record<string, unknown> = {
    m: state.mode,
    t: state.text,
    f: state.fontId,
    b: state.backgroundId === "upload" ? "midnight" : state.backgroundId,
    p: state.position,
  };
  if (state.mode === "verse" && state.reference) compact.r = state.reference;
  if (state.backgroundId === CUSTOM_BACKGROUND_ID && state.colors) compact.c = state.colors;
  if (state.ink) compact.i = state.ink;
  if (state.dim !== 0.3) compact.d = Math.round(state.dim * 100) / 100;
  if (state.size !== 1) compact.s = Math.round(state.size * 100) / 100;
  if (state.align !== "center") compact.a = state.align;
  if (state.textStyle !== "plain") compact.y = state.textStyle;
  if (!state.credit) compact.k = 0;
  if (state.place) compact.x = [Math.round(state.place.x * 1000) / 1000, Math.round(state.place.y * 1000) / 1000];
  if (state.blur && state.backgroundId !== "upload") compact.u = Math.round(state.blur * 100) / 100;
  return toBase64Url(JSON.stringify(compact));
}

/**
 * The design in a share code, or null when the code is broken. Unknown fonts
 * and backgrounds fall back to the defaults, and every value is clamped, so a
 * hand-edited link can't break the page.
 */
export function decodeDesign(code: string): MakerShareState | null {
  if (!code || code.length > 2000) return null;
  let raw: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(code));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    raw = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!isMakerMode(raw.m)) return null;
  const mode = raw.m;
  const str = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
  const num = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  const fontId = MAKER_FONTS.some((f) => f.id === raw.f) ? (raw.f as string) : MAKER_FONTS[0]!.id;
  const colors =
    Array.isArray(raw.c) && raw.c.length === 2 && raw.c.every((c) => typeof c === "string" && HEX.test(c))
      ? ([raw.c[0], raw.c[1]] as [string, string])
      : undefined;
  let backgroundId = typeof raw.b === "string" ? raw.b : "";
  if (backgroundId === CUSTOM_BACKGROUND_ID ? !colors : !MAKER_BACKGROUNDS.some((bg) => bg.id === backgroundId)) {
    backgroundId = MAKER_BACKGROUNDS[0]!.id;
  }
  return {
    mode,
    text: str(raw.t, TEXT_LIMIT[mode]),
    reference: mode === "verse" ? str(raw.r, 40) : "",
    fontId,
    backgroundId,
    colors: backgroundId === CUSTOM_BACKGROUND_ID ? colors : undefined,
    ink: typeof raw.i === "string" && HEX.test(raw.i) ? raw.i : null,
    position: POSITIONS.includes(raw.p as MakerPosition) ? (raw.p as MakerPosition) : "middle",
    dim: num(raw.d, 0.3, 0, 0.7),
    size: num(raw.s, 1, 0.7, 1.4),
    align: raw.a === "left" ? "left" : "center",
    textStyle: TEXT_STYLES.includes(raw.y as MakerTextStyle) ? (raw.y as MakerTextStyle) : "plain",
    credit: raw.k !== 0,
    // Only links made after these two settings existed carry them.
    ...(Array.isArray(raw.x) && raw.x.length === 2 && raw.x.every((v) => typeof v === "number" && Number.isFinite(v))
      ? { place: { x: Math.min(1, Math.max(0, raw.x[0] as number)), y: Math.min(1, Math.max(0, raw.x[1] as number)) } }
      : {}),
    ...(raw.u !== undefined ? { blur: num(raw.u, 0, 0, 1) } : {}),
  };
}

/** A random but pleasant design: any gradient, font and style. */
export function randomLook(random: () => number = Math.random): Pick<MakerShareState, "fontId" | "backgroundId" | "textStyle" | "position"> {
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length) % items.length]!;
  const gradients = MAKER_BACKGROUNDS.filter((bg) => bg.kind === "gradient");
  return {
    fontId: pick(MAKER_FONTS).id,
    backgroundId: pick(gradients).id,
    textStyle: pick(["plain", "plain", "card", "outline"] as const),
    position: pick(POSITIONS),
  };
}
