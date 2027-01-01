import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { DIP_MS, downloadShow, SAVED_MS } from "./download-show.ts";

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
afterEach(() => {
  mock.timers.tick(DIP_MS + SAVED_MS);
  mock.timers.reset();
});

test("a download fills, ticks and goes back to the arrow", () => {
  downloadShow.begin("a");
  assert.equal(downloadShow.step("a"), "busy");
  assert.equal(downloadShow.progress("a"), null);
  downloadShow.part("a", 0.4);
  assert.equal(downloadShow.progress("a"), 0.4);
  mock.timers.tick(5_000);
  downloadShow.saved("a");
  mock.timers.tick(0);
  assert.equal(downloadShow.step("a"), "saved");
  mock.timers.tick(SAVED_MS);
  assert.equal(downloadShow.step("a"), "idle");
});

test("a very quick one still shows one whole dip before the tick", () => {
  downloadShow.begin("a");
  mock.timers.tick(60);
  downloadShow.saved("a");
  downloadShow.stop("a"); // The work is over, which doesn't take the tick away.
  mock.timers.tick(DIP_MS - 61);
  assert.equal(downloadShow.step("a"), "busy");
  mock.timers.tick(1);
  assert.equal(downloadShow.step("a"), "saved");
});

test("a failed one or a limit goes back to the arrow, never to a tick", () => {
  downloadShow.begin("a");
  downloadShow.stop("a");
  assert.equal(downloadShow.step("a"), "idle");
  downloadShow.saved("a");
  mock.timers.tick(DIP_MS);
  assert.equal(downloadShow.step("a"), "idle");
});

test("only the picture that is being saved shows it, and a late answer for another one changes nothing", () => {
  downloadShow.begin("a");
  assert.equal(downloadShow.step("b"), "idle");
  downloadShow.begin("b");
  downloadShow.part("a", 0.9);
  downloadShow.saved("a");
  mock.timers.tick(DIP_MS);
  assert.equal(downloadShow.step("b"), "busy");
  assert.equal(downloadShow.progress("b"), null);
  downloadShow.stop("b");
});
