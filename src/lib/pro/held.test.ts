import assert from "node:assert/strict";
import { test } from "node:test";
import { oldForNo, type Held } from "./held.ts";

const copy = (readAt: number, checkedAt = readAt): Held => ({ readAt, checkedAt, catalog: {} as Held["catalog"] });

test("a \"no\" from an old copy is checked again", () => {
  assert.equal(oldForNo(undefined, 1_000), true);
  assert.equal(oldForNo(copy(0), 180_000), true);
});

test("asking for a newer copy doesn't make the old one new", () => {
  assert.equal(oldForNo(copy(0, 180_000), 180_001), true);
});

test("wrong addresses in a row read the packs once", () => {
  assert.equal(oldForNo(copy(180_000), 180_500), false);
});
