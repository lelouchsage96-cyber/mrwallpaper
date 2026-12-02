import assert from "node:assert/strict";
import { test } from "node:test";
import { tileRects } from "./banner-tiles.ts";

test("a 3240 × 1920 banner gives three centred 1080 × 1440 tiles", () => {
  const rects = tileRects(3240, 1920);
  assert.deepEqual(rects.map((r) => [r.position, r.x, r.y, r.w, r.h]), [
    ["left", 0, 240, 1080, 1440],
    ["middle", 1080, 240, 1080, 1440],
    ["right", 2160, 240, 1080, 1440],
  ]);
});

test("a very wide banner is limited by height and centred horizontally", () => {
  const rects = tileRects(3000, 800);
  assert.equal(rects[0].h, 800);
  assert.equal(rects[0].w, 600);
  assert.equal(rects[0].x, (3000 - 1800) / 2);
  assert.equal(rects[2].x + rects[2].w, 3000 - (3000 - 1800) / 2);
});
