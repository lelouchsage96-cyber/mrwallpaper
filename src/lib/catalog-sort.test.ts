import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogHref, catalogOrder, parseCatalogSort, usefulTags } from "./catalog-sort.ts";

test("default sort keeps the indexable URL clean", () => {
  assert.equal(catalogHref("/wallpapers/anime", {}), "/wallpapers/anime");
  assert.equal(catalogHref("/wallpapers/anime", { sort: "trending", page: 1 }), "/wallpapers/anime");
  assert.equal(catalogHref("/wallpapers/anime", { sort: "latest", page: 2 }), "/wallpapers/anime?sort=latest&page=2");
  assert.equal(catalogHref("/wallpapers", { q: "cars", page: 3 }), "/wallpapers?q=cars&page=3");
});

test("sort parsing ignores unknown values", () => {
  assert.equal(parseCatalogSort("latest"), "latest");
  assert.equal(parseCatalogSort("popular"), "popular");
  assert.equal(parseCatalogSort("trending"), undefined);
  assert.equal(parseCatalogSort("downloads"), undefined);
  assert.equal(catalogOrder("popular"), "downloads");
  assert.equal(catalogOrder(undefined), "trending");
});

test("tag chips drop generic phone-wallpaper phrases", () => {
  assert.deepEqual(
    usefulTags(["anime phone background", "One Piece", "anime", "luffy", "vertical anime wallpaper", "one piece"], "Anime"),
    ["one piece", "luffy"],
  );
});
