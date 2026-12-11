import assert from "node:assert/strict";
import { test } from "node:test";
import { fitText, isLight, MAKER_SCREENS, makerModeFor, wrapText } from "./wallpaper-maker.ts";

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
