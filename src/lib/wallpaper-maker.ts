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
  /** Its own stylesheet, fetched only when the font is picked, so the maker
   * page doesn't download fonts nobody uses. */
  lazyHref?: string;
};

const GOOGLE_FONTS = "https://fonts.googleapis.com/css2?display=swap&family=";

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
  // Open-licence (OFL) fonts, each fetched only when picked.
  { id: "gothic", label: "Gothic", family: '"Pirata One", Georgia, serif', weight: 400, scale: 1.2, lazyHref: `${GOOGLE_FONTS}Pirata+One` },
  { id: "spiked", label: "Spiked", family: '"Grenze Gotisch", Georgia, serif', weight: 800, upper: true, tracking: 0.01, scale: 1.08, lazyHref: `${GOOGLE_FONTS}Grenze+Gotisch:wght@800` },
  { id: "rounded", label: "Rounded", family: "Fredoka, Outfit, system-ui, sans-serif", weight: 700, upper: true, tracking: 0.02, scale: 0.92, lazyHref: `${GOOGLE_FONTS}Fredoka:wght@700` },
  { id: "poster", label: "Poster", family: '"Barlow Semi Condensed", Outfit, system-ui, sans-serif', weight: 700, upper: true, tracking: -0.01, scale: 1.02, lazyHref: `${GOOGLE_FONTS}Barlow+Semi+Condensed:wght@700` },
  { id: "retro", label: "Retro", family: 'Shrikhand, "Archivo Black", cursive', weight: 400, scale: 0.92, lazyHref: `${GOOGLE_FONTS}Shrikhand` },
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
export type MakerTextStyle =
  | "plain"
  | "card"
  | "outline"
  | "chrome"
  | "glow"
  | "echo"
  | "fold"
  | "liquid"
  | "fill"
  | "arc"
  | "metal";

/** The font each newer style looks best in. Picking the style switches to it;
 * the visitor can still pick any other font afterwards. */
export const STYLE_FONTS: Partial<Record<MakerTextStyle, string>> = {
  echo: "rounded",
  fold: "poster",
  liquid: "chunky",
  fill: "chunky",
  arc: "retro",
  metal: "spiked",
};

export type MakerPosition = "upper" | "middle" | "lower";

/** Where the text block's centre sits, as a share of the height. */
const POSITION_Y: Record<MakerPosition, number> = { upper: 0.43, middle: 0.55, lower: 0.7 };

/** The same on phone wallpapers, where the newest lock screens have a tall
 * clock that reaches almost halfway down and buttons near the bottom. */
const PHONE_POSITION_Y: Record<MakerPosition, number> = { upper: 0.55, middle: 0.66, lower: 0.77 };
const PHONE_CLOCK_BOTTOM = 0.49;
const PHONE_BUTTONS_TOP = 0.87;

/**
 * The centre of the text block for a Position choice, in pixels. On phones the
 * whole block, `blockHeight` tall, starts below the clock; text too long to
 * fit above the buttons as well runs on towards the bottom edge.
 */
export function textCenterY(position: MakerPosition, w: number, h: number, blockHeight: number): number {
  if (h < w * 1.4) return h * POSITION_Y[position];
  const half = blockHeight / 2;
  const top = h * PHONE_CLOCK_BOTTOM + half;
  const bottom = h * PHONE_BUTTONS_TOP - half;
  return Math.min(Math.max(top, Math.min(h * PHONE_POSITION_Y[position], bottom)), h * 0.92 - half);
}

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
    // Echo stacks faded copies above the words, so it gets less room per line.
    maxHeight: h * (design.mode === "name" ? 0.3 : 0.36) * Math.max(1, sizeScale) * (textStyle === "echo" ? 0.7 : 1),
    lineHeight,
    measureAt,
  });

  const reference = design.mode === "verse" ? design.reference.trim().toUpperCase() : "";
  const refSize = Math.max(w * 0.026, Math.min(w * 0.034, size * 0.45));
  const refGap = reference ? size * 0.9 : 0;
  // Room above the first line for the echo copies.
  const extraTop = textStyle === "echo" ? size * ECHO_STEP * ECHO_COPIES : 0;
  const blockHeight = extraTop + lines.length * size * lineHeight + (reference ? refGap + refSize : 0);
  const widest = Math.max(...lines.map((line) => measureAt(line, size)), reference ? w * 0.3 : 0);
  const padX = w * 0.07;
  const padY = size * 0.9;
  const isCard = textStyle === "card";

  // Centre of the text block. A dragged spot is kept fully on the wallpaper.
  let centerX = w / 2;
  let centerY = textCenterY(design.position, w, h, blockHeight + (isCard ? padY * 2 : 0));
  const place = design.place;
  if (place && Number.isFinite(place.x) && Number.isFinite(place.y)) {
    const boxW = Math.min(w, widest + (isCard ? padX * 2 : 0));
    const boxH = blockHeight + (isCard ? padY * 2 : 0);
    const mx = w * 0.04;
    const my = h * 0.04;
    centerX = boxW + mx * 2 >= w ? w / 2 : clampRange(place.x * w, boxW / 2 + mx, w - boxW / 2 - mx);
    centerY = boxH + my * 2 >= h ? h / 2 : clampRange(place.y * h, boxH / 2 + my, h - boxH / 2 - my);
  }
  let y = centerY - blockHeight / 2 + extraTop + size * lineHeight * 0.5;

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

  // Where each line sits, so styles that paint the whole block at once
  // (picture fill, folds, liquid) can reach every line.
  const placed = lines.map((line, i) => ({ line, y: y + i * size * lineHeight }));
  const lineCenter = (line: string) => (align === "left" ? x + ctx.measureText(line).width / 2 : x);

  if (textStyle === "fill") {
    drawPictureFill(ctx, placed, x, size, w, h, bg, photo, design.ink);
  } else if (textStyle === "fold") {
    drawFoldBlock(ctx, placed, x, size, align, design.ink);
  } else if (textStyle === "liquid") {
    drawLiquidBlock(ctx, placed, x, size, w, h);
    const first = placed[0];
    const last = placed[placed.length - 1];
    if (first && last) {
      const firstWidth = ctx.measureText(first.line).width;
      const lastWidth = ctx.measureText(last.line).width;
      drawSparkle(ctx, lineCenter(first.line) - firstWidth * 0.42, first.y - size * 0.55, size * 0.24);
      drawSparkle(ctx, lineCenter(last.line) + lastWidth * 0.5 + size * 0.32, last.y - size * 0.42, size * 0.3);
    }
  } else {
    for (const { line, y: lineY } of placed) {
      if (textStyle === "chrome") drawChromeLine(ctx, line, x, lineY, size);
      else if (textStyle === "glow") drawGlowLine(ctx, line, x, lineY, size, design.ink);
      else if (textStyle === "echo") drawEchoLine(ctx, line, x, lineY, size, design.ink);
      else if (textStyle === "metal") drawMetalLine(ctx, line, x, lineY, size);
      else if (textStyle === "arc") drawArcLine(ctx, line, lineCenter(line), lineY, size, (font.tracking ?? 0) * size);
      else {
        if (textStyle === "outline") ctx.strokeText(line, x, lineY);
        ctx.fillText(line, x, lineY);
      }
    }
  }
  y += lines.length * size * lineHeight;

  // The verse reference and credit after a styled block: plain, readable ink.
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  if (textStyle === "chrome") {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = w * 0.01;
    ctx.fillStyle = "#e4e0f0";
  } else if (textStyle === "glow") {
    ctx.shadowColor = "rgba(168,85,247,0.9)";
    ctx.shadowBlur = size * 0.3;
  } else if (textStyle === "liquid") {
    ctx.fillStyle = "#d6e9fb";
  } else if (textStyle === "metal" || textStyle === "fill") {
    ctx.fillStyle = "#e6e6ea";
  } else if (textStyle === "arc") {
    ctx.fillStyle = "#dff3ff";
  } else {
    ctx.fillStyle = design.ink;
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

const ECHO_COPIES = 4;
const ECHO_STEP = 0.24;

type PlacedLine = { line: string; y: number };

/** A canvas the size of the wallpaper, for effects that need the letters'
 * shape as a mask. */
function scratchCanvas(w: number, h: number, ctx: Ctx): Ctx | null {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const out = canvas.getContext("2d") as Ctx | null;
  if (!out) return null;
  out.font = ctx.font;
  out.textAlign = ctx.textAlign;
  out.textBaseline = ctx.textBaseline;
  if ("letterSpacing" in ctx && "letterSpacing" in out) out.letterSpacing = ctx.letterSpacing ?? "0px";
  return out;
}

/** The words repeated above themselves in fading copies. */
function drawEchoLine(ctx: Ctx, line: string, x: number, y: number, size: number, ink: string) {
  ctx.save();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = ink;
  for (let i = ECHO_COPIES; i >= 1; i--) {
    ctx.globalAlpha = 0.16 + (ECHO_COPIES - i) * 0.15;
    ctx.fillText(line, x, y - i * size * ECHO_STEP);
  }
  ctx.globalAlpha = 1;
  ctx.fillText(line, x, y);
  ctx.restore();
}

/** Scripts whose letters join or stack, so a word drawn letter by letter breaks:
 * Arabic, Devanagari and the other Indian scripts, Tibetan, Burmese, Khmer. */
const JOINED_SCRIPT = /[\u0600-\u08ff\u0900-\u0dff\u0f00-\u109f\u1780-\u17ff\ufb50-\ufdff\ufe70-\ufeff]/;
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

/**
 * The pieces a line may be drawn in, from left to right: letters where letters
 * stand alone (an emoji or an accented letter stays whole), words where they join.
 */
export function drawnPieces(line: string): { pieces: string[]; byLetter: boolean } {
  const byLetter = !JOINED_SCRIPT.test(line);
  const pieces = !byLetter
    ? line.split(/(\s+)/).filter(Boolean)
    : typeof Intl !== "undefined" && "Segmenter" in Intl
      ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(line), (part) => part.segment)
      : Array.from(line);
  return { pieces: RIGHT_TO_LEFT.test(line) ? pieces.reverse() : pieces, byLetter };
}

/** Bold letters, each casting a soft shadow onto the next, as if folded. */
function drawFoldBlock(ctx: Ctx, placed: PlacedLine[], x: number, size: number, align: MakerAlign, ink: string) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = size * 0.12;
  ctx.shadowOffsetX = size * 0.04;
  ctx.shadowOffsetY = size * 0.02;
  ctx.fillStyle = ink;
  for (const { line, y } of placed) ctx.fillText(line, x, y);
  ctx.restore();

  const shade = isLight(ink) ? "rgba(0,0,0,0.9)" : "rgba(255,255,255,0.7)";
  const far = 10000;
  const pad = Math.ceil(size * 0.6);
  const boxH = Math.ceil(size * 1.8);
  for (const { line, y } of placed) {
    const { pieces: chars, byLetter } = drawnPieces(line);
    // Long verses keep the simple drop shadow; one pass per letter would be
    // slow. So do scripts whose letters can't be drawn one by one.
    if (chars.length > 60 || !byLetter || RIGHT_TO_LEFT.test(line)) continue;
    const lineWidth = ctx.measureText(line).width;
    const left = align === "left" ? x : x - lineWidth / 2;
    let prefix = "";
    const starts = chars.map((char) => {
      const start = ctx.measureText(prefix).width;
      prefix += char;
      return start;
    });
    for (let i = 1; i < chars.length; i++) {
      const char = chars[i]!;
      if (!char.trim() || !chars[i - 1]!.trim()) continue;
      const charWidth = ctx.measureText(char).width;
      const piece = document.createElement("canvas");
      piece.width = Math.ceil(charWidth + pad * 2);
      piece.height = boxH;
      const pctx = piece.getContext("2d") as Ctx | null;
      if (!pctx) continue;
      pctx.font = ctx.font;
      pctx.textAlign = "left";
      pctx.textBaseline = "middle";
      pctx.fillStyle = ink;
      pctx.fillText(char, pad, boxH / 2);
      // The letter before casts its shadow only onto this letter.
      pctx.globalCompositeOperation = "source-atop";
      pctx.shadowColor = shade;
      pctx.shadowBlur = size * 0.2;
      pctx.shadowOffsetX = far + size * 0.24;
      pctx.fillStyle = "#000";
      pctx.fillText(chars[i - 1]!, pad + (starts[i - 1]! - starts[i]!) - far, boxH / 2);
      ctx.drawImage(piece, left + starts[i]! - pad, y - boxH / 2);
    }
  }
}

/** Glossy liquid chrome in white and blue, with a bright beveled edge. */
function drawLiquidBlock(ctx: Ctx, placed: PlacedLine[], x: number, size: number, w: number, h: number) {
  ctx.save();
  ctx.shadowColor = "transparent";
  ctx.lineJoin = "round";
  // Dark rim, then a pale blue edge just inside it.
  ctx.strokeStyle = "#06101f";
  ctx.lineWidth = Math.max(3, size * 0.13);
  for (const { line, y } of placed) ctx.strokeText(line, x, y);
  ctx.strokeStyle = "#a9d4ff";
  ctx.lineWidth = Math.max(1.5, size * 0.055);
  for (const { line, y } of placed) ctx.strokeText(line, x, y);
  ctx.restore();

  const layer = scratchCanvas(w, h, ctx);
  if (!layer) return;
  layer.fillStyle = "#ffffff";
  for (const { line, y } of placed) layer.fillText(line, x, y);
  layer.globalCompositeOperation = "source-atop";
  for (const { y } of placed) {
    const top = y - size * 0.55;
    const bottom = y + size * 0.5;
    const base = layer.createLinearGradient(0, top, 0, bottom);
    base.addColorStop(0, "#f7fbff");
    base.addColorStop(0.3, "#bcdcff");
    base.addColorStop(0.5, "#0e2f57");
    base.addColorStop(0.62, "#3d78b5");
    base.addColorStop(0.82, "#e9f4ff");
    base.addColorStop(1, "#7aa9d8");
    layer.fillStyle = base;
    layer.fillRect(0, top, w, bottom - top);
    // Swirls of light running across the letters.
    const swirl = layer.createLinearGradient(w * 0.15, top - size, w * 0.85, bottom + size);
    const stops = ["rgba(255,255,255,0.8)", "rgba(20,60,120,0.55)", "rgba(255,255,255,0.15)", "rgba(110,180,240,0.6)", "rgba(255,255,255,0.85)", "rgba(10,30,70,0.6)", "rgba(220,240,255,0.7)"];
    stops.forEach((color, i) => swirl.addColorStop(i / (stops.length - 1), color));
    layer.fillStyle = swirl;
    layer.fillRect(0, top, w, bottom - top);
    // A soft bright blob, like light caught in the chrome.
    const glint = layer.createRadialGradient(w * 0.42, y - size * 0.15, 0, w * 0.42, y - size * 0.15, size * 1.4);
    glint.addColorStop(0, "rgba(255,255,255,0.75)");
    glint.addColorStop(1, "rgba(255,255,255,0)");
    layer.fillStyle = glint;
    layer.fillRect(0, top, w, bottom - top);
  }
  ctx.drawImage(layer.canvas, 0, 0);
}

/** A four-pointed star of light. */
function drawSparkle(ctx: Ctx, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.shadowColor = "rgba(190,225,255,0.9)";
  ctx.shadowBlur = r * 0.6;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  const thin = r * 0.09;
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + thin, cy - thin, cx + r, cy);
  ctx.quadraticCurveTo(cx + thin, cy + thin, cx, cy + r);
  ctx.quadraticCurveTo(cx - thin, cy + thin, cx - r, cy);
  ctx.quadraticCurveTo(cx - thin, cy - thin, cx, cy - r);
  ctx.fill();
  ctx.restore();
}

/** The letters as windows onto the picture; everything else goes dark. With
 * a colour background, the letters show the gradient instead. */
function drawPictureFill(
  ctx: Ctx,
  placed: PlacedLine[],
  x: number,
  size: number,
  w: number,
  h: number,
  bg: MakerBackground,
  photo: HTMLImageElement | null | undefined,
  ink: string,
) {
  const layer = scratchCanvas(w, h, ctx);
  if (!layer) {
    for (const { line, y } of placed) ctx.fillText(line, x, y);
    return;
  }
  layer.fillStyle = "#ffffff";
  for (const { line, y } of placed) layer.fillText(line, x, y);
  layer.globalCompositeOperation = "source-in";
  if (bg.kind === "photo" && photo && photo.complete && photo.naturalWidth > 0) {
    // Fit the whole picture across the words, so every letter shows part of it.
    const widest = Math.max(...placed.map(({ line }) => layer.measureText(line).width));
    const top = (placed[0]?.y ?? h / 2) - size * 0.6;
    const bottom = (placed[placed.length - 1]?.y ?? h / 2) + size * 0.6;
    const left = layer.textAlign === "left" ? x : x - widest / 2;
    layer.save();
    layer.translate(left, top);
    drawCover(layer, photo, widest, bottom - top);
    layer.restore();
  } else if (bg.kind === "gradient") {
    const gradient = layer.createLinearGradient(0, 0, w * 0.4, h);
    bg.colors.forEach((color, i) => gradient.addColorStop(i / (bg.colors.length - 1), color));
    layer.fillStyle = gradient;
    layer.fillRect(0, 0, w, h);
  } else {
    layer.fillStyle = ink;
    layer.fillRect(0, 0, w, h);
  }
  ctx.save();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#050507";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(layer.canvas, 0, 0);
  // A faint edge so dark parts of the picture still read as letters.
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = Math.max(1, size * 0.018);
  ctx.lineJoin = "round";
  for (const { line, y } of placed) ctx.strokeText(line, x, y);
  ctx.restore();
}

/** Engraved silver with hard bands of light, for sharp gothic letters. */
function drawMetalLine(ctx: Ctx, line: string, x: number, y: number, size: number) {
  const top = y - size * 0.5;
  const bottom = y + size * 0.45;
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.16, "#9a9aa3");
  gradient.addColorStop(0.3, "#f6f6fa");
  gradient.addColorStop(0.48, "#34343c");
  gradient.addColorStop(0.6, "#e2e2e8");
  gradient.addColorStop(0.78, "#707079");
  gradient.addColorStop(1, "#fbfbfd");
  ctx.save();
  ctx.lineJoin = "miter";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = size * 0.12;
  ctx.shadowOffsetY = size * 0.03;
  ctx.strokeStyle = "#0a0a0c";
  ctx.lineWidth = Math.max(2, size * 0.08);
  ctx.strokeText(line, x, y);
  ctx.shadowColor = "transparent";
  ctx.fillStyle = gradient;
  ctx.fillText(line, x, y);
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = Math.max(0.6, size * 0.008);
  ctx.strokeText(line, x - size * 0.008, y - size * 0.01);
  ctx.restore();
}

/** The words curved into an arch, with a deep shiny side under each letter. */
function drawArcLine(ctx: Ctx, line: string, cx: number, y: number, size: number, tracking: number) {
  const chars = drawnPieces(line).pieces;
  ctx.save();
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  ctx.textAlign = "center";
  ctx.shadowColor = "transparent";
  const widths = chars.map((char) => ctx.measureText(char).width + tracking);
  const total = widths.reduce((sum, value) => sum + value, 0);
  // A gentle arch: the wider the line, the bigger the circle it sits on.
  const radius = Math.max(total * 0.95, size * 3.2);
  const depth = Math.max(4, Math.round(size * 0.16));
  const step = Math.max(1, size * 0.012);
  // Lift the arch by half its bend so it stays centred where the line was.
  const sag = radius * (1 - Math.cos(total / radius / 2));
  y -= sag / 2;
  const sides = ["#24208a", "#3550d6", "#1fb6ef", "#5a3fd0", "#1b8f70", "#62e88f"];

  const drawAt = (offset: number, paint: (char: string, i: number) => void) => {
    let angle = -total / radius / 2;
    chars.forEach((char, i) => {
      const half = widths[i]! / radius / 2;
      angle += half;
      ctx.save();
      ctx.translate(cx, y + radius + offset);
      ctx.rotate(angle);
      ctx.translate(0, -radius);
      paint(char, i);
      ctx.restore();
      angle += half;
    });
  };

  // The side: copies stepping down, shifting through blue, violet and green.
  for (let d = depth; d >= 1; d--) {
    ctx.fillStyle = sides[Math.floor(((depth - d) / depth) * sides.length) % sides.length]!;
    drawAt(d * step, (char) => ctx.fillText(char, 0, 0));
  }
  // A green glow along the bottom edge.
  ctx.save();
  ctx.shadowColor = "rgba(120,255,140,0.55)";
  ctx.shadowBlur = size * 0.2;
  ctx.fillStyle = "#1b5e3f";
  drawAt(depth * step, (char) => ctx.fillText(char, 0, 0));
  ctx.restore();
  // The face: icy blue fading to lime, with a dark rim.
  const face = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.45);
  face.addColorStop(0, "#d9f4ff");
  face.addColorStop(0.45, "#c9f0e8");
  face.addColorStop(1, "#e8ff7a");
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#0b1030";
  ctx.lineWidth = Math.max(1.5, size * 0.04);
  drawAt(0, (char) => {
    ctx.strokeText(char, 0, 0);
    ctx.fillStyle = face;
    ctx.fillText(char, 0, 0);
  });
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
const TEXT_STYLES: MakerTextStyle[] = ["plain", "card", "outline", "chrome", "glow", "echo", "fold", "liquid", "fill", "arc", "metal"];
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
