import assert from "node:assert/strict";
import { test } from "node:test";
import {
  customBackground,
  decodeDesign,
  drawnPieces,
  encodeDesign,
  fitText,
  isLight,
  MAKER_BACKGROUNDS,
  MAKER_FONTS,
  MAKER_SCREENS,
  makerModeFor,
  STYLE_FONTS,
  randomLook,
  wrapText,
} from "./wallpaper-maker.ts";

// One unit per character, so widths are easy to reason about.
const measure = (line: string) => line.length;

test("wraps words to the line width", () => {
  assert.deepEqual(wrapText("be still and know", 8, measure), ["be still", "and know"]);
});

test("keeps typed line breaks and drops blank lines", () => {
  assert.deepEqual(wrapText("first line\n\nsecond", 40, measure), ["first line", "second"]);
});

test("a word longer than the line gets a line of its own", () => {
  assert.deepEqual(wrapText("a extraordinarily b", 5, measure), ["a", "extraordinarily", "b"]);
});

test("fitText shrinks until the text fits the box", () => {
  const out = fitText({
    text: "one two three four five six seven eight nine ten",
    start: 100,
    min: 10,
    maxWidth: 1000,
    maxHeight: 300,
    lineHeight: 1.2,
    measureAt: (line, size) => line.length * size * 0.5,
  });
  assert.ok(out.size < 100 && out.size >= 10);
  assert.ok(out.lines.length * out.size * 1.2 <= 300);
});

test("fitText stops at the minimum size", () => {
  const out = fitText({ text: "x".repeat(500), start: 50, min: 20, maxWidth: 10, maxHeight: 10, lineHeight: 1, measureAt: (l, s) => l.length * s });
  assert.equal(out.size, 20);
});

test("isLight tells light inks from dark ones", () => {
  assert.equal(isLight("#ffffff"), true);
  assert.equal(isLight("#1c1b22"), false);
});

test("every screen preset is portrait", () => {
  assert.ok(MAKER_SCREENS.every((screen) => screen.height > screen.width));
});

test("makerModeFor suggests a verse for faith wallpapers and a quote for motivational ones", () => {
  assert.equal(makerModeFor({ categorySlug: "bible-verse", tags: [] }), "verse");
  assert.equal(makerModeFor({ categorySlug: "aesthetic", tags: ["Jesus", "pink"] }), "verse");
  assert.equal(makerModeFor({ categorySlug: "motivational-quotes", tags: [] }), "quote");
  assert.equal(makerModeFor({ categorySlug: "anime", tags: ["cat", "night"] }), null);
});

const shared = {
  mode: "verse" as const,
  text: "Be still — and know ✨",
  reference: "Psalm 46:10",
  fontId: "script",
  backgroundId: "custom",
  colors: ["#112233", "#ffeedd"] as [string, string],
  ink: "#e9c46a",
  position: "lower" as const,
  dim: 0.3,
  size: 1.2,
  align: "left" as const,
  textStyle: "card" as const,
  credit: false,
};

test("a share code round-trips a design, unicode included", () => {
  const code = encodeDesign(shared);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeDesign(code), shared);
});

test("an uploaded photo is shared on the default background", () => {
  const out = decodeDesign(encodeDesign({ ...shared, backgroundId: "upload", colors: undefined }));
  assert.equal(out?.backgroundId, "midnight");
});

test("broken or hand-edited codes are rejected or clamped", () => {
  assert.equal(decodeDesign("not-a-code"), null);
  assert.equal(decodeDesign(""), null);
  const hacked = Buffer.from(JSON.stringify({ m: "name", t: "x".repeat(99), f: "nope", b: "custom", s: 9, d: -1, p: "side" })).toString("base64url");
  const out = decodeDesign(hacked);
  assert.equal(out?.text.length, 24);
  assert.equal(out?.fontId, "elegant");
  assert.equal(out?.backgroundId, "midnight");
  assert.equal(out?.size, 1.4);
  assert.equal(out?.dim, 0);
  assert.equal(out?.position, "middle");
});

test("custom colours pick a readable text colour", () => {
  assert.equal(customBackground("#ffffff", "#eeeeee").ink, "#1c1b22");
  assert.equal(customBackground("#000000", "#222222").ink, "#ffffff");
});

test("randomLook only picks gradients", () => {
  for (const r of [0, 0.3, 0.6, 0.99]) {
    const look = randomLook(() => r);
    assert.ok(MAKER_BACKGROUNDS.find((bg) => bg.id === look.backgroundId)?.kind === "gradient");
  }
});

test("a share code keeps a dragged spot, the photo softening and the new text styles", () => {
  const state = {
    mode: "quote" as const,
    text: "Shine",
    reference: "",
    fontId: MAKER_FONTS[0]!.id,
    backgroundId: MAKER_BACKGROUNDS[0]!.id,
    ink: null,
    position: "middle" as const,
    dim: 0.3,
    size: 1,
    align: "center" as const,
    textStyle: "chrome" as const,
    credit: true,
    place: { x: 0.25, y: 0.8 },
    blur: 0.4,
  };
  const back = decodeDesign(encodeDesign(state));
  assert.deepEqual(back?.place, { x: 0.25, y: 0.8 });
  assert.equal(back?.blur, 0.4);
  assert.equal(back?.textStyle, "chrome");
  assert.equal(decodeDesign(encodeDesign({ ...state, textStyle: "glow" }))?.textStyle, "glow");
});

test("credit sits inside the 3-tile strip on banners and inside the circle on PFPs", async () => {
  const { creditSpot } = await import("./wallpaper-maker.ts");
  const { tileRects } = await import("./banner-tiles.ts");
  const [tile] = tileRects(3240, 1920);
  const banner = creditSpot(3240, 1920);
  assert.ok(banner.y > tile!.y && banner.y + banner.size / 2 < tile!.y + tile!.h);
  const pfp = creditSpot(1080, 1080);
  // Distance from the centre stays inside the round crop.
  assert.ok(Math.abs(pfp.y - 540) + pfp.size < 540);
  assert.equal(creditSpot(1179, 2556).y, 2556 * 0.935);
});

test("share codes keep the newer text styles", () => {
  for (const style of ["echo", "fold", "liquid", "fill", "arc", "metal"] as const) {
    const code = encodeDesign({
      mode: "name", text: "Soul", reference: "", fontId: "rounded", backgroundId: "midnight",
      ink: null, position: "middle", dim: 0.3, size: 1, align: "center", textStyle: style, credit: true,
    });
    const back = decodeDesign(code);
    assert.equal(back?.textStyle, style);
    assert.equal(back?.fontId, "rounded");
  }
});

test("every style's suggested font exists and loads on its own", () => {
  for (const fontId of Object.values(STYLE_FONTS)) {
    assert.ok(MAKER_FONTS.some((f) => f.id === fontId), fontId);
  }
  for (const f of MAKER_FONTS.filter((f) => f.lazyHref)) {
    assert.match(f.lazyHref!, /^https:\/\/fonts\.googleapis\.com\/css2\?/);
  }
});

test("phone text starts below the lock screen clock in every position", async () => {
  const { textCenterY } = await import("./wallpaper-maker.ts");
  const [w, h] = [1179, 2556];
  for (const share of [0.05, 0.2, 0.36]) {
    const block = h * share;
    const [upper, middle, lower] = (["upper", "middle", "lower"] as const).map((p) => textCenterY(p, w, h, block));
    assert.ok(upper! - block / 2 >= h * 0.489, `top at ${share}`);
    assert.ok(lower! + block / 2 <= h * 0.93, `bottom at ${share}`);
    assert.ok(upper! <= middle! && middle! <= lower!);
  }
  assert.ok(textCenterY("middle", w, h, h * 0.6) + h * 0.3 <= h * 0.921);
  // Banners and PFPs have no clock.
  assert.equal(textCenterY("middle", 3240, 1920, 500), 1920 * 0.55);
  assert.equal(textCenterY("upper", 1080, 1080, 300), 1080 * 0.43);
});

test("letter effects keep joined scripts and emoji whole", () => {
  assert.deepEqual(drawnPieces("Hi yo"), { pieces: ["H", "i", " ", "y", "o"], byLetter: true });
  assert.deepEqual(drawnPieces("a👨‍👩‍👧é"), { pieces: ["a", "👨‍👩‍👧", "é"], byLetter: true });
  assert.deepEqual(drawnPieces("शुभ प्रभात"), { pieces: ["शुभ", " ", "प्रभात"], byLetter: false });
  // Drawn left to right, so the first Arabic word comes last.
  assert.deepEqual(drawnPieces("صباح الخير"), { pieces: ["الخير", " ", "صباح"], byLetter: false });
});
