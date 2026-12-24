import assert from "node:assert/strict";
import { test } from "node:test";
import { createBudget, findSeoConflicts, runPool, wordSimilarity } from "./bulk-upload.ts";

const tick = (ms = 1) => new Promise((resolve) => setTimeout(resolve, ms));

test("runPool runs everything, never more than the limit, and one failure stops nothing", async () => {
  let running = 0;
  let most = 0;
  const done: number[] = [];
  const error = console.error;
  console.error = () => {};
  await runPool(Array.from({ length: 25 }, (_, i) => i), 4, async (n) => {
    running += 1;
    most = Math.max(most, running);
    await tick(n % 3);
    running -= 1;
    if (n === 7) throw new Error("one picture failed");
    done.push(n);
  });
  console.error = error;
  assert.equal(most, 4);
  assert.equal(done.length, 24);
});

test("the budget holds work back, and something too big runs alone", async () => {
  const take = createBudget(100);
  let used = 0;
  let most = 0;
  let aloneOk = false;
  const job = async (need: number) => {
    const release = await take(need);
    used += need;
    if (need > 100) aloneOk = used === need;
    else most = Math.max(most, used);
    await tick(2);
    used -= need;
    release();
    release(); // a second release must not free more
  };
  await Promise.all([60, 60, 30, 500, 40, 40, 40].map(job));
  assert.ok(most <= 100);
  assert.ok(aloneOk);
  assert.equal(used, 0);
});

const text = (id: string, title: string, primaryKeyword: string, contentType = "wallpaper") => ({ id, title, primaryKeyword, contentType });

test("SEO conflicts: published items and earlier items of the batch, same kind only", () => {
  const conflicts = findSeoConflicts(
    [
      text("a", "Red Porsche at Night", "red porsche wallpaper"),
      text("b", "Porsche Red at Night", "porsche night drive"),
      text("c", "Snowy Everest Ridge", "everest snow wallpaper"),
      text("d", "Quiet Forest Lake", "forest lake wallpaper"),
      text("e", "Quiet Forest Lake", "forest lake wallpaper", "pfp"),
    ],
    [text("w1", "Everest Ridge Snowy", "something else"), text("w2", "Red Porsche at Night", "x", "banner")],
  );
  assert.deepEqual(Object.keys(conflicts).sort(), ["b", "c"]);
  assert.match(conflicts.b, /in this batch/);
  assert.doesNotMatch(conflicts.c, /in this batch/);
});

test("empty keywords never clash", () => {
  assert.deepEqual(findSeoConflicts([text("a", "Blue Moon Rise", ""), text("b", "Green Tea Cup", "")], []), {});
  assert.equal(wordSimilarity("", ""), 0);
});
