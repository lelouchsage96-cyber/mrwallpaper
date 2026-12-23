import assert from "node:assert/strict";
import { test } from "node:test";
import { itemPath } from "./item-path.ts";

test("each kind of item links to its own page", () => {
  assert.equal(itemPath({ id: "1", slug: "moon", canonical_path: null }), "/wallpaper/moon");
  assert.equal(itemPath({ id: "1", slug: "moon", canonical_path: "/wallpaper/moon" }), "/wallpaper/moon");
  assert.equal(itemPath({ id: "1", slug: "cat", canonical_path: "/pfp/cat" }), "/pfp/cat");
  assert.equal(itemPath({ id: "9", slug: null, canonical_path: "/banner/sky" }), "/banner/9");
});
