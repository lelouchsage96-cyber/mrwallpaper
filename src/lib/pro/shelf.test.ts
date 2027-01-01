import assert from "node:assert/strict";
import { test } from "node:test";
import { EARLY_PACK, EMPTY_CATALOG, emptyEarlyPack, packPage, type ProCatalog, type ProItem } from "./catalog.ts";
import { mix, onShelf, proDesignId, shareOf, shelfOf, startingWith } from "./shelf.ts";

const NOW = Date.parse("2027-01-06T12:00:00Z");
const item = (id: string, extra: Partial<ProItem> = {}): ProItem => ({
  id, title: id, width: 2160, height: 3840, bytes: 1, mime: "image/png", blur: "", addedAt: NOW, ...extra,
});
const early = (id: string, title: string, addedAt: number, category = "anime", extra: Partial<ProItem> = {}): ProItem =>
  item(id, {
    title,
    addedAt,
    opensAt: NOW + 1,
    from: { wallpaperId: `w-${id}`, path: `/wallpaper/${id}-slug`, files: [], moved: false },
    page: { about: "A quiet street after the rain.", alt: title, seoTitle: "", keyword: "", device: "phone", category: { id: category, name: category === "anime" ? "Anime" : "Nature", slug: category } },
    ...extra,
  });
const catalog = (extra: Partial<ProCatalog> = {}): ProCatalog => ({
  ...EMPTY_CATALOG,
  open: true,
  packs: [
    { ...emptyEarlyPack(), items: [early("e1", "Old Lantern", 1), early("e2", "Blue Foxes", 2, "nature"), early("e3", "Café Window", 3, "anime", { width: 3840, height: 2160 })] },
    { id: "one", title: "Words", about: "", published: true, createdAt: 1, items: [item("p1", { title: "Keep Going" }), item("p2")] },
    { id: "draft", title: "Draft", about: "", published: false, createdAt: 2, items: [item("z")] },
  ],
  ...extra,
});

test("a member's shelf holds every early and pack design, and no draft", () => {
  const shelf = shelfOf(catalog());
  assert.deepEqual(shelf.map(({ design }) => design), ["e3", "e2", "p1", "e1", "p2"]);
  assert.deepEqual(shelf.map(({ id, slug, kind }) => [id, slug, kind])[0], ["w-e3", "e3-slug", "early"]);
  assert.deepEqual(shelf.map(({ id, slug, kind }) => [id, slug, kind])[2], ["pro-p1", "p1", "pro"]);
  assert.equal(proDesignId("pro-p1"), "p1");
  assert.equal(proDesignId("w-e3"), null);
  assert.deepEqual(shelfOf(catalog({ open: false })), []);
  assert.deepEqual(shelfOf(null), []);
  assert.ok(!JSON.stringify(shelf).includes("files"), "nothing says where the files are");
});

test("search finds them by their words, and only when it asks for something", () => {
  const shelf = shelfOf(catalog());
  const find = (q: string, more = {}) => onShelf(shelf, { q, ...more }).map(({ design }) => design);
  assert.deepEqual(find("fox wallpaper"), ["e2"]);
  assert.deepEqual(find("blue foxes 4k"), ["e2"]);
  assert.deepEqual(find("cafe"), ["e3"]);
  assert.deepEqual(find("anime rain"), ["e3", "e1"]);
  assert.deepEqual(find("words"), ["p1", "p2"], "by the name of its pack");
  assert.deepEqual(find("fox lantern"), [], "every word counts");
  assert.deepEqual(find("iphone wallpapers"), []);
  assert.deepEqual(find("", { category: "nature" }), ["e2"]);
  assert.deepEqual(find("", { device: "tablet" }), []);
  assert.deepEqual(find("", { device: "all", shape: "landscape" }), ["e3"]);
});

test("they sit at the teasers' places first, then keep coming, and nothing before them moves", () => {
  const free = Array.from({ length: 12 }, (_, at) => `f${at}`);
  const mine = ["a", "b", "c", "d", "e", "g", "h"];
  const list = mix(free, mine, { places: [2, 5] });
  assert.deepEqual(list, ["f0", "f1", "a", "f2", "f3", "b", "f4", "f5", "f6", "c", "f7", "f8", "f9", "d", "f10", "f11"]);
  // More free ones arriving while scrolling leave the earlier part as it is.
  assert.deepEqual(mix([...free, "f12", "f13"], mine, { places: [2, 5] }).slice(0, list.length), list);
  assert.deepEqual(mix(free.slice(0, 1), mine.slice(0, 2), { places: [0], rest: true }), ["a", "f0", "b"]);
  assert.deepEqual(mix([], ["a", "b"], { places: [1], rest: true }), ["a", "b"]);
  assert.deepEqual(mix(free, [], { places: [1] }), free);
  assert.equal(mix(Array.from({ length: 24 }, () => 0), Array.from({ length: 9 }, () => 1), { places: [4, 10, 18, 22, 26, 29] }).length, 30, "whole rows");
});

test("the same designs lead for members and visitors, and pages share out the rest", () => {
  const shelf = shelfOf(catalog());
  assert.deepEqual(startingWith(shelf, ["p2", "gone", "e1"]).map(({ design }) => design), ["p2", "e1", "e3", "e2", "p1"]);
  const mine = Array.from({ length: 20 }, (_, at) => at);
  assert.deepEqual(shareOf(mine, 1, false), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([...shareOf(mine, 1, false), ...shareOf(mine, 2, false), ...shareOf(mine, 3, true)], mine);
  assert.deepEqual(shareOf(mine, 9, true), []);
});

test("a pack's design has a page of its own, a draft and an early one don't", () => {
  const two = catalog({ weekly: null });
  const found = packPage(two, "p1", NOW)!;
  assert.deepEqual([found.pack, found.path, found.others.map(({ id }) => id)], ["Words", "/wallpaper/p1", ["p2"]]);
  assert.equal([packPage(two, "p1", NOW)!.free, packPage(two, "p2", NOW)!.free].filter(Boolean).length, 1, "one of them is this week's free one");
  assert.equal(packPage(two, "z", NOW), null);
  assert.equal(packPage(two, "e1", NOW), null);
  assert.equal(packPage({ ...two, open: false }, "p1", NOW), null);
  assert.equal(two.packs[0]!.id, EARLY_PACK);
});
