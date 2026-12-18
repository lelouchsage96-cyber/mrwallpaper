import assert from "node:assert/strict";
import { test } from "node:test";
import {
  catalogHref,
  catalogOrder,
  catalogSortOptions,
  parseCatalogCategory,
  parseCatalogDevice,
  parseCatalogSort,
  usefulTags,
} from "./catalog-sort.ts";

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

test("filters are kept in a stable order and defaults are dropped", () => {
  assert.equal(
    catalogHref("/wallpapers", { q: "moon", category: "space", device: "phone", sort: "latest", page: 2 }),
    "/wallpapers?q=moon&category=space&device=phone&sort=latest&page=2",
  );
  assert.equal(catalogHref("/wallpapers", { category: undefined, device: undefined }), "/wallpapers");
});

test("device and category parsing reject unknown values", () => {
  assert.equal(parseCatalogDevice("tablet"), "tablet");
  assert.equal(parseCatalogDevice("all"), undefined);
  assert.equal(parseCatalogDevice("desktop"), undefined);
  assert.equal(parseCatalogCategory("bible-verse"), "bible-verse");
  assert.equal(parseCatalogCategory("Bible Verse"), undefined);
  assert.equal(parseCatalogCategory("x'; drop"), undefined);
});

test("sort labels read as best match when searching", () => {
  assert.equal(catalogSortOptions(true)[0]?.label, "Best match");
  assert.equal(catalogSortOptions(false)[0]?.label, "Trending");
  assert.equal(catalogSortOptions(false).find((o) => o.id === "latest")?.label, "Newest");
  assert.equal(catalogSortOptions(false).find((o) => o.id === "week")?.label, "This week");
});

test("this week is a sort of its own", () => {
  assert.equal(parseCatalogSort("week"), "week");
  assert.equal(catalogOrder("week"), "week");
  assert.equal(catalogHref("/wallpapers", { sort: "week" }), "/wallpapers?sort=week");
});
