import assert from "node:assert/strict";
import { test } from "node:test";
import { safeNextPath } from "./next-path.ts";

test("keeps paths on this site, with their query and hash", () => {
  assert.equal(safeNextPath("/pfp/night-cat"), "/pfp/night-cat");
  assert.equal(safeNextPath("/app/explore?q=red%20car&sort=latest#top"), "/app/explore?q=red%20car&sort=latest#top");
});

test("falls back when there is no usable path", () => {
  assert.equal(safeNextPath(undefined), "/app");
  assert.equal(safeNextPath(42), "/app");
  assert.equal(safeNextPath("app"), "/app");
  assert.equal(safeNextPath("https://example.com"), "/app");
  assert.equal(safeNextPath("javascript:alert(1)"), "/app");
});

test("never leaves the site", () => {
  for (const value of ["//example.com", "/\\example.com", "/\t/example.com", "/\n/example.com", "/.//example.com", "/..//example.com", "///example.com"]) {
    assert.equal(safeNextPath(value), "/app", JSON.stringify(value));
  }
});
