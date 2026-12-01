import assert from "node:assert/strict";
import { test } from "node:test";
import { SEARCH_ALIASES, normalizeQuery, searchGroups } from "./search-terms.ts";

test("stop words are dropped but a query of only stop words still searches", () => {
  assert.deepEqual(searchGroups("free 4k anime wallpaper").phrase, "anime");
  assert.deepEqual(searchGroups("wallpaper").phrase, "wallpaper");
});

test("queries are normalised: case, accents and punctuation", () => {
  assert.equal(normalizeQuery("  Café — LOVE!! "), "cafe love");
  assert.deepEqual(searchGroups("").groups, []);
});

test("couples searches reach love and romantic designs", () => {
  const [group] = searchGroups("couples").groups;
  assert.ok(group);
  for (const term of ["couples", "couple", "romantic", "lovers"]) assert.ok(group.includes(term), term);
});

test("car slang expands to the car vocabulary", () => {
  const [group] = searchGroups("jdm").groups;
  assert.ok(group?.includes("cars"));
  assert.ok(searchGroups("car").groups[0]?.includes("supercar"));
});

test("space searches cover planets and the moon", () => {
  assert.ok(searchGroups("planet").groups[0]?.includes("galaxy"));
  assert.ok(searchGroups("moon").groups[0]?.includes("lunar"));
});

test("each word becomes its own group, capped at six", () => {
  const { groups } = searchGroups("one two three four five six seven eight");
  assert.equal(groups.length, 6);
});

test("aliases never contain very short substrings that match unrelated titles", () => {
  // Matching is `like %term%`, so "art" would hit "start", "star" would hit "start".
  for (const [key, values] of Object.entries(SEARCH_ALIASES)) {
    for (const value of values) assert.ok(value.length >= 3, `${key} -> "${value}" is too short`);
    assert.equal(values.includes("star"), false, `${key} uses "star"`);
    assert.equal(values.includes("art"), false, `${key} uses "art"`);
  }
});
