import { test } from "node:test";
import assert from "node:assert/strict";
import { highlightParts, matchScore, normalizeSuggestQuery, suggest, type SuggestIndex } from "./search-suggest.ts";

const index: SuggestIndex = {
  terms: [
    { text: "mountain", weight: 40 },
    { text: "moon", weight: 90 },
    { text: "full moon", weight: 12 },
    { text: "Anime", weight: 300 },
    { text: "minimal", weight: 50 },
    { text: "moonlight", weight: 5 },
  ],
  categories: [
    { name: "Anime", slug: "anime" },
    { name: "Bible Verses", slug: "bible-verse" },
    { name: "Minimal", slug: "minimal" },
  ],
  wallpapers: [
    { id: "1", slug: "moon-glow", title: "Moon Glow", categoryName: "Space", thumbnailUrl: "/t/1", weight: 10 },
    { id: "2", slug: "blue-moon", title: "Blue Moon Rising", categoryName: "Space", thumbnailUrl: "/t/2", weight: 99 },
    { id: "3", slug: "harmony", title: "Harmony", categoryName: "Minimal", thumbnailUrl: "/t/3", weight: 500 },
  ],
};

test("normalize keeps words and drops punctuation", () => {
  assert.equal(normalizeSuggestQuery("  Bible   Verse!! "), "bible verse");
});

test("match score prefers prefixes, then word starts, then contains", () => {
  assert.equal(matchScore("Moon Glow", "moo"), 3);
  assert.equal(matchScore("Blue Moon Rising", "moo"), 2);
  assert.equal(matchScore("Harmony", "mon"), 1);
  assert.equal(matchScore("Harmony", "mo"), 0);
  assert.equal(matchScore("bible-verse", "verse"), 2);
});

test("terms rank by match quality then popularity", () => {
  const result = suggest(index, "mo");
  assert.deepEqual(result.terms, ["moon", "mountain", "moonlight", "full moon"]);
});

test("a term that equals a suggested collection is not repeated", () => {
  const result = suggest(index, "ani");
  assert.deepEqual(result.categories.map((c) => c.slug), ["anime"]);
  assert.ok(!result.terms.includes("anime"));
});

test("collections match on name or slug words", () => {
  assert.deepEqual(suggest(index, "verse").categories.map((c) => c.slug), ["bible-verse"]);
});

test("wallpapers by name need two characters and rank prefix first", () => {
  assert.deepEqual(suggest(index, "m").wallpapers, []);
  assert.deepEqual(suggest(index, "moon").wallpapers.map((w) => w.id), ["1", "2"]);
  assert.equal("weight" in (suggest(index, "moon").wallpapers[0] ?? {}), false);
});

test("empty query suggests nothing", () => {
  assert.deepEqual(suggest(index, "   "), { terms: [], categories: [], wallpapers: [] });
});

test("highlight splits around the typed text", () => {
  assert.deepEqual(highlightParts("Blue Moon", "moo"), [
    { text: "Blue ", match: false },
    { text: "Moo", match: true },
    { text: "n", match: false },
  ]);
  assert.deepEqual(highlightParts("Sky", "x"), [{ text: "Sky", match: false }]);
});
