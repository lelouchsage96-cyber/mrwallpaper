import assert from "node:assert/strict";
import { test } from "node:test";
import { areaInPicture, readLockContrast, whiteContrast } from "./lock-contrast.ts";

test("white against black, white and grey", () => {
  assert.ok(Math.abs(whiteContrast([0, 0, 0, 255]) - 21) < 0.01);
  assert.ok(Math.abs(whiteContrast([255, 255, 255, 255]) - 1) < 0.01);
  assert.ok(whiteContrast([235, 235, 235, 255]) < 1.4);
  assert.ok(whiteContrast([120, 160, 220, 255]) > 2);
});

test("areas follow the part of the picture the phone shows", () => {
  const [x, y, w, h] = areaInPicture(1080, 1920, [0, 0, 1, 1]);
  assert.ok(x > 90 && x < 100 && y === 0 && h === 1920);
  assert.ok(Math.abs(w / h - 1290 / 2796) < 0.001);
  const tall = areaInPicture(1000, 3000, [0, 0, 1, 1]);
  assert.ok(tall[0] === 0 && tall[1] > 0 && tall[2] === 1000);
});

test("a picture that is not there yet is left alone", () => {
  assert.equal(readLockContrast({ naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement), null);
});
