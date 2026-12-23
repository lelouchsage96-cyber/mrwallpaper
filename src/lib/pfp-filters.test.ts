import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePage, parsePfpQuery, parsePfpSort, pfpHref } from "./pfp-filters.ts";

test("pfpHref keeps the default URL clean", () => {
  assert.equal(pfpHref({}), "/pfps");
  assert.equal(pfpHref({ sort: "trending", page: 1 }), "/pfps");
  assert.equal(pfpHref({ category: "anime" }), "/pfps/anime");
});

test("pfpHref keeps the search when the sort or category changes", () => {
  assert.equal(pfpHref({ sort: "latest", q: "cat" }), "/pfps?q=cat&sort=latest");
  assert.equal(pfpHref({ category: "anime", q: " cat ", sort: "downloads" }), "/pfps/anime?q=cat&sort=downloads");
  assert.equal(pfpHref({ category: "anime", page: 3 }), "/pfps/anime?page=3");
});

test("parsers ignore unknown or empty values", () => {
  assert.equal(parsePfpSort("popular"), undefined);
  assert.equal(parsePfpSort("favorites"), "favorites");
  assert.equal(parsePfpQuery("   "), undefined);
  assert.equal(parsePfpQuery("  dark   aesthetic "), "dark aesthetic");
  assert.equal(parsePfpQuery("x".repeat(100))?.length, 80);
  assert.equal(parsePfpQuery(2024), "2024");
  assert.equal(parsePage(1), undefined);
  assert.equal(parsePage("3"), 3);
  assert.equal(parsePage(2.7), 2);
  assert.equal(parsePage("abc"), undefined);
});

test("searches the router parsed as a number or a boolean still count", () => {
  assert.equal(parsePfpQuery(911), "911");
  assert.equal(parsePfpQuery(true), "true");
  assert.equal(parsePfpQuery(null), undefined);
  assert.equal(parsePfpQuery({ a: 1 }), undefined);
});
