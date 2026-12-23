import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

// Read as text: boot-script.ts pulls in modules this runner can't resolve.
const source = readFileSync(new URL("./boot-script.ts", import.meta.url), "utf8");
const script = /export const STORAGE_SCRIPT = `([^`]+)`/.exec(source)?.[1] ?? "";

test("a browser that refuses storage gets a stand-in", () => {
  const window: Record<string, unknown> = {};
  Object.defineProperty(window, "localStorage", { configurable: true, get: () => { throw new Error("SecurityError"); } });
  Object.defineProperty(window, "sessionStorage", { configurable: true, get: () => null });
  vm.runInNewContext(script, { window, Map, Array, Object, String });
  const storage = window.localStorage as Storage;
  assert.equal(storage.getItem("a"), null);
  storage.setItem("a", "1");
  assert.equal(storage.getItem("a"), "1");
  assert.equal(storage.length, 1);
  assert.equal(storage.key(0), "a");
  storage.removeItem("a");
  assert.equal(storage.length, 0);
  assert.equal((window.sessionStorage as Storage).getItem("x"), null);
});

test("working storage is left alone", () => {
  const real = { getItem: () => "kept" };
  const window = { localStorage: real, sessionStorage: real };
  vm.runInNewContext(script, { window, Map, Array, Object, String });
  assert.equal(window.localStorage, real);
});
