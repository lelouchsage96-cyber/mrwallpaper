import assert from "node:assert/strict";
import { test } from "node:test";
import { getExploreCategoryUrl, normalizeCategoryKey, resolveExploreCategory } from "./explore-links.ts";

const categories = [
  { slug: "motivational", name: "Motivational / Quotes" },
  { slug: "bible-verses", name: "Bible Verses" },
  { slug: "amoled", name: "AMOLED" },
  { slug: "anime", name: "Anime" },
];

test("explore URL uses the category's own slug", () => {
  for (const category of categories) {
    assert.equal(getExploreCategoryUrl(category), `/app/explore?category=${category.slug}`);
  }
  assert.equal(getExploreCategoryUrl({ categorySlug: "bible-verses" }), "/app/explore?category=bible-verses");
  assert.equal(getExploreCategoryUrl("anime"), "/app/explore?category=anime");
});

test("explore URL encodes unusual slugs and drops empty ones", () => {
  assert.equal(getExploreCategoryUrl("a&b c"), "/app/explore?category=a%26b+c");
  assert.equal(getExploreCategoryUrl(""), "/app/explore");
  assert.equal(getExploreCategoryUrl({ categorySlug: null }), "/app/explore");
  assert.equal(getExploreCategoryUrl(undefined), "/app/explore");
  assert.equal(getExploreCategoryUrl("undefined"), "/app/explore");
});

test("category keys normalize names with punctuation", () => {
  assert.equal(normalizeCategoryKey("Motivational / Quotes"), "motivational-quotes");
  assert.equal(normalizeCategoryKey("Bible Verses"), "bible-verses");
});

test("query value resolves by exact slug, then slug or name", () => {
  assert.equal(resolveExploreCategory("anime", categories)?.slug, "anime");
  assert.equal(resolveExploreCategory("AMOLED", categories)?.slug, "amoled");
  assert.equal(resolveExploreCategory("Bible Verses", categories)?.slug, "bible-verses");
  assert.equal(resolveExploreCategory("motivational-quotes", categories)?.slug, "motivational");
});

test("unknown or empty values fall back to no category", () => {
  assert.equal(resolveExploreCategory("xyz", categories), undefined);
  assert.equal(resolveExploreCategory("", categories), undefined);
  assert.equal(resolveExploreCategory(undefined, categories), undefined);
  assert.equal(resolveExploreCategory("anime", []), undefined);
});
