import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compactCount,
  MIN_POPULAR_CATEGORY_SIZE,
  pickFeatured,
  pickRandom,
  rankPopularCategories,
  type CategoryStat,
} from "./home-discovery.ts";

const cat = (id: string, sortOrder = 0) => ({ id, slug: id, sortOrder });

test("popular categories rank by recent downloads, then size, then editorial order", () => {
  const categories = [cat("a", 1), cat("b", 2), cat("c", 3), cat("d", 4)];
  const stats: CategoryStat[] = [
    { categoryId: "a", wallpaperCount: 40, recentDownloads: 5 },
    { categoryId: "b", wallpaperCount: 20, recentDownloads: 50 },
    { categoryId: "c", wallpaperCount: 60, recentDownloads: 5 },
    { categoryId: "d", wallpaperCount: 60, recentDownloads: 5 },
  ];
  const ranked = rankPopularCategories(categories, stats, 10).map((item) => item.category.id);
  assert.deepEqual(ranked, ["b", "c", "d", "a"]);
});

test("popular categories skip thin categories and respect the limit", () => {
  const categories = [cat("big"), cat("thin"), cat("other")];
  const stats: CategoryStat[] = [
    { categoryId: "big", wallpaperCount: 30, recentDownloads: 1 },
    { categoryId: "thin", wallpaperCount: MIN_POPULAR_CATEGORY_SIZE - 1, recentDownloads: 999 },
    { categoryId: "other", wallpaperCount: 30, recentDownloads: 0 },
  ];
  assert.deepEqual(
    rankPopularCategories(categories, stats, 1).map((item) => item.category.id),
    ["big"],
  );
  assert.deepEqual(
    rankPopularCategories(categories, stats, 5).map((item) => item.category.id),
    ["big", "other"],
  );
});

test("popular categories fall back to the hand-picked list without download data", () => {
  const categories = [cat("anime"), cat("motivational"), cat("nature")];
  assert.deepEqual(
    rankPopularCategories(categories, [], 6).map((item) => item.category.slug),
    ["motivational", "anime"],
  );
  // Stats without downloads still drop thin fallback categories.
  const stats: CategoryStat[] = [
    { categoryId: "anime", wallpaperCount: 2, recentDownloads: 0 },
    { categoryId: "motivational", wallpaperCount: 50, recentDownloads: 0 },
  ];
  assert.deepEqual(
    rankPopularCategories(categories, stats, 6).map((item) => item.category.slug),
    ["motivational"],
  );
});

test("popular categories never come up empty while categories exist", () => {
  const categories = [cat("anime"), cat("motivational")];
  const stats: CategoryStat[] = [
    { categoryId: "anime", wallpaperCount: 3, recentDownloads: 9 },
    { categoryId: "motivational", wallpaperCount: 2, recentDownloads: 0 },
  ];
  assert.deepEqual(
    rankPopularCategories(categories, stats, 6).map((item) => item.category.slug),
    ["motivational", "anime"],
  );
  assert.deepEqual(rankPopularCategories([], stats, 6), []);
});

test("featured picks keep editors first, top up with loved, and never repeat", () => {
  const w = (id: string) => ({ id });
  const { items, editorIds } = pickFeatured(
    [w("e1"), w("wotd"), w("e2")],
    [w("e2"), w("l1"), w("l2"), w("l3")],
    4,
    new Set(["wotd"]),
  );
  assert.deepEqual(items.map((item) => item.id), ["e1", "e2", "l1", "l2"]);
  assert.deepEqual([...editorIds].sort(), ["e1", "e2"]);
});

test("featured picks work with no editors' choice at all", () => {
  const { items, editorIds } = pickFeatured([], [{ id: "a" }, { id: "b" }], 8);
  assert.deepEqual(items.map((item) => item.id), ["a", "b"]);
  assert.equal(editorIds.size, 0);
});

test("compact counts", () => {
  assert.equal(compactCount(0), "0");
  assert.equal(compactCount(999), "999");
  assert.equal(compactCount(1000), "1k");
  assert.equal(compactCount(1250), "1.2k");
  assert.equal(compactCount(12_900), "12k");
  assert.equal(compactCount(-4), "0");
});

test("pickRandom stays in range", () => {
  assert.equal(pickRandom([]), undefined);
  assert.equal(pickRandom(["a", "b", "c"], () => 0), "a");
  assert.equal(pickRandom(["a", "b", "c"], () => 0.9999), "c");
  assert.equal(pickRandom(["a", "b", "c"], () => 1), "c");
});
