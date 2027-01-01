import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryBucket } from "./fake-patreon.testkit.ts";
import { ProStore } from "./store.ts";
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

class ShakyBucket extends MemoryBucket {
  failures = 0;
  override async get(key: string) {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error("get: We encountered an internal error. Please try again. (10001)");
    }
    return super.get(key);
  }
}

test("a passing storage error doesn't cost a picture", async () => {
  const bucket = new ShakyBucket();
  const store = new ProStore(bucket, "a secret long enough", "pro", 2);
  await bucket.put("pro/items/abcdef123456/card", "picture");
  bucket.failures = 3;
  assert.equal(await (await store.file("abcdef123456", "card"))?.text(), "picture");
  assert.equal(await store.file("abcdef123456", "full"), null);
});

test("a storage that stays down is an error, not a missing file", async () => {
  const bucket = new ShakyBucket();
  bucket.failures = 9;
  await assert.rejects(new ProStore(bucket, "a secret long enough", "pro", 2).catalog());
});
