import assert from "node:assert/strict";
import { test } from "node:test";
import { colourForQuery, extractPalette, nearestColour, toHex } from "./colours.ts";

test("nearestColour names common colours", () => {
  assert.equal(nearestColour([5, 5, 8]).id, "black");
  assert.equal(nearestColour([250, 250, 250]).id, "white");
  assert.equal(nearestColour([220, 30, 40]).id, "red");
  assert.equal(nearestColour([40, 90, 230]).id, "blue");
  assert.equal(nearestColour([40, 170, 80]).id, "green");
  assert.equal(nearestColour([140, 90, 240]).id, "purple");
  assert.equal(nearestColour([245, 120, 20]).id, "orange");
  assert.equal(nearestColour([250, 210, 30]).id, "yellow");
  assert.equal(nearestColour([110, 70, 45]).id, "brown");
  assert.equal(nearestColour([245, 150, 200]).id, "pink");
  assert.equal(nearestColour([150, 152, 158]).id, "silver");
});

test("extractPalette keeps the biggest distinct colours", () => {
  const px = (r: number, g: number, b: number, n: number) => Array.from({ length: n }, () => [r, g, b, 255]).flat();
  const data = new Uint8ClampedArray([...px(10, 10, 12, 60), ...px(12, 11, 13, 10), ...px(220, 30, 40, 25), ...px(40, 90, 230, 5)]);
  const palette = extractPalette(data, 5).map(toHex);
  assert.equal(palette.length, 3);
  assert.equal(nearestColour(extractPalette(data)[0]).id, "black");
});

test("colourForQuery matches only exact colour words", () => {
  assert.equal(colourForQuery(" Blue ")?.id, "blue");
  assert.equal(colourForQuery("blue car"), undefined);
});
