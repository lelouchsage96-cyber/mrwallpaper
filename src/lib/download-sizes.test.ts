import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aspectLabel,
  coverCrop,
  coverScale,
  downloadSizes,
  qualityLabel,
  screenFitSize,
  sizedFilename,
} from "./download-sizes.ts";

test("quality labels follow the short edge", () => {
  assert.equal(qualityLabel(2944, 5232), "4K");
  assert.equal(qualityLabel(3840, 2160), "4K");
  assert.equal(qualityLabel(1472, 2616), "2K");
  assert.equal(qualityLabel(1128, 2004), "Full HD");
  assert.equal(qualityLabel(736, 1308), "HD");
  assert.equal(qualityLabel(480, 853), "SD");
});

test("aspect labels snap to common screen ratios", () => {
  assert.equal(aspectLabel(2944, 5232), "9:16");
  assert.equal(aspectLabel(1179, 2556), "9:19.5");
  assert.equal(aspectLabel(1080, 2400), "9:20");
  assert.equal(aspectLabel(2944, 1656), "16:9");
  assert.equal(aspectLabel(2048, 2732), "3:4");
  assert.equal(aspectLabel(1000, 1700), "10:17");
  assert.equal(aspectLabel(0, 10), "");
});

test("cover crop keeps the target ratio and stays centered", () => {
  // 9:16 original into a 9:19.5 screen: trim the sides.
  const crop = coverCrop(2944, 5232, 1179, 2556);
  assert.equal(crop.sy, 0);
  assert.equal(crop.sh, 5232);
  assert.ok(Math.abs(crop.sw / crop.sh - 1179 / 2556) < 0.001);
  assert.equal(crop.sx, Math.round((2944 - crop.sw) / 2));
  // Wider target: trim top and bottom.
  const tall = coverCrop(1000, 2000, 1000, 1000);
  assert.deepEqual(tall, { sx: 0, sy: 500, sw: 1000, sh: 1000 });
});

test("sizes never upscale and always start with the original", () => {
  const sizes = downloadSizes({ width: 1128, height: 2004, deviceType: "phone" });
  assert.equal(sizes[0]?.id, "original");
  assert.equal(sizes[0]?.label, "Original Full HD");
  for (const size of sizes.slice(1)) {
    assert.ok(coverScale(1128, 2004, size.width, size.height) <= 1.01, size.id);
  }
  // 1080×1920 fits; 1179×2556 needs a taller original.
  assert.ok(sizes.some((size) => size.id === "1080x1920"));
  assert.ok(!sizes.some((size) => size.id === "1179x2556"));
});

test("a large phone original offers iPhone and Android sizes", () => {
  const ids = downloadSizes({ width: 2944, height: 5232, deviceType: "phone" }).map((size) => size.id);
  assert.ok(ids.includes("1290x2796"));
  assert.ok(ids.includes("1080x2400"));
  assert.ok(!ids.includes("1920x1080"));
});

test("a small original only offers itself", () => {
  assert.deepEqual(
    downloadSizes({ width: 736, height: 1308, deviceType: "phone" }).map((size) => size.id),
    ["original"],
  );
});

test("landscape originals get desktop and landscape tablet sizes", () => {
  const ids = downloadSizes({ width: 2944, height: 1656, deviceType: "tablet" }).map((size) => size.id);
  assert.ok(ids.includes("1920x1080"));
  assert.ok(ids.includes("2560x1440"));
  assert.ok(!ids.includes("3840x2160"));
  assert.ok(!ids.some((id) => id === "1080x2400"));
});

test("presets equal to the original are not repeated", () => {
  const ids = downloadSizes({ width: 1179, height: 2556, deviceType: "phone" }).map((size) => size.id);
  assert.equal(ids.filter((id) => id === "1179x2556").length, 0);
  assert.equal(ids[0], "original");
});

test("fit my screen uses physical pixels and the wallpaper's orientation", () => {
  const fit = screenFitSize({ width: 2944, height: 5232, screenWidth: 393, screenHeight: 852, pixelRatio: 3 });
  assert.deepEqual(fit && [fit.width, fit.height], [1179, 2556]);
  // A phone held sideways still gets a portrait wallpaper.
  const sideways = screenFitSize({ width: 2944, height: 5232, screenWidth: 852, screenHeight: 393, pixelRatio: 3 });
  assert.deepEqual(sideways && [sideways.width, sideways.height], [1179, 2556]);
  // Too small to fill this screen.
  assert.equal(screenFitSize({ width: 736, height: 1308, screenWidth: 393, screenHeight: 852, pixelRatio: 3 }), null);
});

test("sized filenames", () => {
  assert.equal(sizedFilename("ocean-glow.jpg", { width: 1, height: 2, original: true }), "ocean-glow.jpg");
  assert.equal(sizedFilename("ocean-glow.png", { width: 1179, height: 2556, original: false }), "ocean-glow-1179x2556.jpg");
});
