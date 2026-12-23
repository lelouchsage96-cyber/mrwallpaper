import assert from "node:assert/strict";
import { test } from "node:test";
import { SEARCH_ALIASES, normalizeQuery, searchGroups } from "./search-terms.ts";
import { buildVocabulary, editDistance, suggestCorrection } from "./search-terms.ts";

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


test("typo correction maps zero-result queries to catalogue words", () => {
  const vocab = buildVocabulary([
    { text: "anime", n: 120 },
    { text: "animal", n: 40 },
    { text: "football", n: 6 },
    { text: "broken heart", n: 4 },
    { text: "autumn leaves", n: 9 },
    { text: "demon slayer", n: 3 },
  ]);
  assert.equal(suggestCorrection("animae", vocab), "anime");
  assert.equal(suggestCorrection("fotball", vocab), "football");
  assert.equal(suggestCorrection("broken heartes", vocab), "broken heart");
  assert.equal(suggestCorrection("atumn", vocab), "autumn");
  assert.equal(suggestCorrection("anime", vocab), null);
  assert.equal(suggestCorrection("xyzzyq", vocab), null);
  assert.equal(editDistance("hte", "the"), 1);
});

test("typo correction: longer words, joined words and the first letter", () => {
  const vocab = buildVocabulary([
    { text: "motivational", n: 80 },
    { text: "bible verse", n: 60 },
    { text: "aesthetic", n: 90 },
    { text: "galaxy", n: 30 },
    { text: "dark", n: 70 },
    { text: "girl", n: 25 },
    { text: "park", n: 2 },
  ]);
  assert.equal(suggestCorrection("motivatonl", vocab), "motivational");
  assert.equal(suggestCorrection("asthetic", vocab), "aesthetic");
  assert.equal(suggestCorrection("aesthtic dark", vocab), "aesthetic dark");
  assert.equal(suggestCorrection("bibleverse", vocab), "bible verse");
  assert.equal(suggestCorrection("galxy", vocab), "galaxy");
  // Plurals of known words are not "misspelled".
  assert.equal(suggestCorrection("girls", vocab), null);
  // Equal distance: the word sharing the first letter wins over a commoner one.
  assert.equal(suggestCorrection("dqrk", vocab), "dark");
});

test("words in other scripts are searched, not dropped", () => {
  assert.equal(normalizeQuery("नेपाल  Wallpaper"), "नेपाल wallpaper");
  assert.equal(searchGroups("नेपाल").phrase, "नेपाल");
  assert.equal(searchGroups("Любовь").phrase, "любовь");
  assert.equal(searchGroups("한국").phrase, "한국");
});

test("a search with no words looks for exactly what was typed, not for everything", () => {
  assert.deepEqual(searchGroups("❤️").groups, [["❤️"]]);
  assert.deepEqual(searchGroups(" ??? ").groups, [["???"]]);
  // "_" and "\" mean something to the database, so they never reach it.
  assert.deepEqual(searchGroups("__\\").groups, []);
  assert.deepEqual(searchGroups("   ").groups, []);
});
