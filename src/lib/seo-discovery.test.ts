import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  CURATED_COLLECTIONS,
  MIN_INDEXABLE_CATEGORY_SIZE,
  SITEMAP_DEVICE_HUB_PATHS,
  SITEMAP_STATIC_PATHS,
  discoveryCategoryOrder,
  isThinCategoryPage,
  resolveCuratedCollections,
} from "./seo-discovery.ts";

// Visible categories in production on 2026-12-01, in sort order.
const LIVE_CATEGORY_SLUGS = [
  "motivational", "bible-verse", "aesthetic", "anime", "dark", "animals", "cars", "minimal",
  "amoled", "abstract", "vintage", "love", "space", "nature", "city", "islamic",
];
const categories = LIVE_CATEGORY_SLUGS.map((slug) => ({ slug, name: slug.toUpperCase() }));

test("a short single-page category is thin", () => {
  assert.equal(isThinCategoryPage({ page: 1, itemCount: 4, hasMore: false }), true);
  assert.equal(isThinCategoryPage({ page: 1, itemCount: MIN_INDEXABLE_CATEGORY_SIZE - 1, hasMore: false }), true);
});

test("a category at the threshold, with more pages, or past page 1 is not thin", () => {
  assert.equal(isThinCategoryPage({ page: 1, itemCount: MIN_INDEXABLE_CATEGORY_SIZE, hasMore: false }), false);
  assert.equal(isThinCategoryPage({ page: 1, itemCount: 3, hasMore: true }), false);
  assert.equal(isThinCategoryPage({ page: 2, itemCount: 3, hasMore: false }), false);
});

test("every curated collection points at a live category", () => {
  const resolved = resolveCuratedCollections(categories);
  assert.equal(resolved.length, CURATED_COLLECTIONS.length);
  assert.deepEqual(
    resolved.map((item) => item.label),
    ["Motivational", "Anime", "Nature", "Cars", "Love & Couples", "Space"],
  );
});

test("a curated collection whose category is gone is dropped, not linked", () => {
  const withoutSpace = categories.filter((category) => category.slug !== "space");
  const resolved = resolveCuratedCollections(withoutSpace);
  assert.equal(resolved.some((item) => item.slug === "space"), false);
  assert.equal(resolved.length, CURATED_COLLECTIONS.length - 1);
});

test("discovery order puts curated collections first, then the rest, without duplicates", () => {
  const order = discoveryCategoryOrder(categories, 8);
  assert.equal(order.length, 8);
  assert.deepEqual(
    order.map((item) => item.category.slug),
    ["motivational", "anime", "nature", "cars", "love", "space", "bible-verse", "aesthetic"],
  );
  assert.equal(order[4]?.label, "Love & Couples");
  assert.equal(order[6]?.label, "BIBLE-VERSE");
  assert.equal(new Set(order.map((item) => item.category.slug)).size, order.length);
});

test("discovery order copes with an empty list and a zero limit", () => {
  assert.deepEqual(discoveryCategoryOrder([], 8), []);
  assert.deepEqual(discoveryCategoryOrder(categories, 0), []);
});

test("sitemap hub paths are real device hubs, excluding the duplicate /wallpapers/all", () => {
  const seo = readFileSync(new URL("./seo.ts", import.meta.url), "utf8");
  for (const path of SITEMAP_DEVICE_HUB_PATHS) {
    const key = path.replace("/wallpapers/", "");
    assert.match(seo, new RegExp(`\\n  ${key}: \\{`), `${key} missing from DEVICE_HUBS`);
  }
  assert.equal((SITEMAP_DEVICE_HUB_PATHS as readonly string[]).includes("/wallpapers/all"), false);
});

test("sitemap static pages are indexable routes and include the FAQ", () => {
  assert.ok((SITEMAP_STATIC_PATHS as readonly string[]).includes("/faq"));
  const legal = readFileSync(new URL("../routes/legal.$slug.tsx", import.meta.url), "utf8");
  for (const path of SITEMAP_STATIC_PATHS.filter((p) => p.startsWith("/legal/"))) {
    const key = path.replace("/legal/", "");
    assert.match(legal, new RegExp(`\\n  ${key}: \\{`), `${key} missing from legal pages`);
  }
});
