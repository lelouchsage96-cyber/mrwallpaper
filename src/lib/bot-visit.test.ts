import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { botVisitScript } from "./bot-visit.ts";

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";

function open({ width, height, referrer = "", userAgent = WINDOWS }: { width: number; height: number; referrer?: string; userAgent?: string }) {
  const window: Record<string, unknown> = {};
  vm.runInNewContext(botVisitScript("G-TEST"), { window, screen: { width, height }, document: { referrer }, navigator: { userAgent } });
  return window;
}

test("the bot's signature is marked and Google Analytics is switched off for it", () => {
  const window = open({ width: 1600, height: 1600 });
  assert.equal(window.__mwBot, true);
  assert.equal(window["ga-disable-G-TEST"], true);
});

test("every other visit is counted, on unusual screens too", () => {
  for (const visit of [
    { width: 1920, height: 1080 },
    { width: 1600, height: 900 },
    { width: 1600, height: 1200 },
    { width: 1920, height: 1920 },
    { width: 800, height: 600 },
    { width: 360, height: 800, userAgent: ANDROID },
    { width: 3440, height: 1440 },
    { width: 1600, height: 1600, userAgent: MAC },
    { width: 1600, height: 1600, referrer: "https://www.google.com/" },
  ]) {
    assert.deepEqual(open(visit), {}, JSON.stringify(visit));
  }
});

test("a browser that lacks any of this is counted, not broken", () => {
  const window: Record<string, unknown> = {};
  vm.runInNewContext(botVisitScript("G-TEST"), { window });
  assert.deepEqual(window, {});
});
