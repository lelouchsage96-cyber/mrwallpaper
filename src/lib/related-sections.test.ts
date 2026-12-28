import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRelatedSections, relatedCategoriesFrom } from "./related-sections.ts";

const card = (id: string, categoryId = "cur") => ({
  id,
  categoryId,
  categoryName: categoryId.toUpperCase(),
  categorySlug: categoryId,
});

test("related categories skip the current one and rank by frequency", () => {
  const similar = [card("a"), card("b", "nature"), card("c", "space"), card("d", "space"), card("e", "cars")];
  assert.deepEqual(
    relatedCategoriesFrom(similar, "cur", 2).map((c) => c.slug),
    ["space", "nature"],
  );
  assert.deepEqual(relatedCategoriesFrom([card("a")], "cur"), []);
});

test("sections never repeat a wallpaper or include the current one", () => {
  const sections = buildRelatedSections({
    currentId: "self",
    similar: [card("self"), card("a"), card("b")],
    sameCategory: [card("b"), card("c"), card("d")],
    relatedCategories: [card("a"), card("d"), card("e", "x")],
    limits: { similar: 2, sameCategory: 1, related: 5 },
  });
  assert.deepEqual(sections.similar.map((c) => c.id), ["a", "b"]);
  assert.deepEqual(sections.sameCategory.map((c) => c.id), ["c"]);
  assert.deepEqual(sections.related.map((c) => c.id), ["d", "e"]);
});

test("half of the same-category strip goes to less seen items, without repeats", () => {
  const card = (id: string) => ({ id });
  const pool = ["t1", "t2", "t3", "t4", "t5"].map(card);
  const sections = buildRelatedSections({
    currentId: "me", similar: [card("s1"), card("n1")], sameCategory: pool, relatedCategories: [],
    lessSeen: ["n1", "me", "n2", "n3", "t1"].map(card), limits: { sameCategory: 4 },
  });
  assert.deepEqual(sections.sameCategory.map((item) => item.id), ["t1", "t2", "n2", "n3"]);
  const plain = buildRelatedSections({ currentId: "me", similar: [], sameCategory: pool, relatedCategories: [], limits: { sameCategory: 4 } });
  assert.deepEqual(plain.sameCategory.map((item) => item.id), ["t1", "t2", "t3", "t4"]);
});
