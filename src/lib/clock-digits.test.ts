import assert from "node:assert/strict";
import { test } from "node:test";
import { clockText, layoutClock } from "./clock-digits.ts";

test("every time fits the phone screen, centred digits with two dots", () => {
  for (let h = 0; h < 24; h++)
    for (const m of ["00", "11", "48", "59"]) {
      const text = `${h}:${m}`;
      const clock = layoutClock(text);
      assert.equal(clock.glyphs.length, text.length - 1);
      assert.equal(clock.dots.length, 2);
      assert.ok(clock.width > 600 && clock.width < 1290 * 0.88, `${text} is ${clock.width} wide`);
    }
});

test("the clock keeps the visitor's own hour style and always gets plain digits", () => {
  const now = new Date(2026, 11, 31, 16, 5);
  assert.equal(clockText("4:05", now), "4:05");
  assert.equal(clockText("16:05", now), "16:05");
  assert.equal(clockText("16.05", now), "16:05");
  assert.equal(clockText("१६:०५", now), "4:05");
  assert.equal(clockText("下午4:05", now), "4:05");
});
