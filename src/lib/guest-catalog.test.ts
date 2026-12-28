import assert from "node:assert/strict";
import { test } from "node:test";
import { GUEST_SETTINGS, GuestCatalog, likeTest, type CatalogData, type PackedWallpaper } from "./guest-catalog.ts";

const category = (id: string, name: string, extra = {}) => ({
  id, slug: id, name, description: "", cover_url: null, sort_order: 1, is_visible: true, is_featured: false,
  intro: null, seo_title: null, seo_description: null, canonical_path: null, robots: "index", ...extra,
});

let clock = 1_000;
const item = (id: string, title: string, extra: {
  category?: string; downloads?: number; path?: string; device?: string; format?: string; tags?: number[]; published?: number;
} = {}): PackedWallpaper => [
  id, `${id}-slug`, title, `About ${title}`, null, extra.category ?? "cars", "free", extra.downloads ?? 0, 0,
  extra.format ?? "jpg", extra.device ?? "phone", 1080, 1920, 100, null, null, null, null,
  extra.path ?? null, "index", extra.published ?? (clock += 1), clock, clock,
  `https://cdn/${id}-t.webp`, `https://cdn/${id}-p.jpg`, 720, 1280, null, extra.tags ?? [],
];

const data = (wallpapers: PackedWallpaper[], extra: Partial<CatalogData> = {}): CatalogData => ({
  v: 1, builtAt: 1, tags: ["Neon", "Night", "Rain"], firstTags: [], wallpapers,
  hidden: [["gone1", "old-page", "removed", null]],
  categories: [category("cars", "Cars"), category("anime", "Anime"), category("secret", "Secret", { is_visible: false })],
  downloads: [], featured: [["wotd", "a"]], redirects: [["/wallpaper/x", "/wallpaper/y", 301]], settings: { ads_enabled: true },
  ...extra,
});

const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id);

test("trending puts the last 30 days' downloads first, then all-time downloads", () => {
  const now = Date.now();
  const catalog = new GuestCatalog(data(
    [item("a", "Old favourite", { downloads: 90 }), item("b", "Rising", { downloads: 2 }), item("c", "Quiet", { downloads: 5 })],
    { downloads: [["b", now - 86_400_000], ["a", now - 32 * 86_400_000]] },
  ));
  assert.deepEqual(ids(catalog.cardList({ order: "trending", limit: 9 })), ["b", "a", "c"]);
  assert.deepEqual(ids(catalog.cardList({ order: "downloads", limit: 9 })), ["a", "c", "b"]);
  assert.deepEqual(ids(catalog.cardList({ order: "fresh", limit: 1, offset: 1 })), ["b"]);
});

test("wallpapers, PFPs, banners, tablets and videos never mix", () => {
  const catalog = new GuestCatalog(data([
    item("w", "Wall"), item("p", "Face", { path: "/pfp/p-slug" }), item("n", "Strip", { path: "/banner/n-slug" }),
    item("t", "Wide", { device: "tablet" }), item("v", "Clip", { format: "mp4" }),
  ]));
  assert.deepEqual(ids(catalog.cardList({ order: "fresh", limit: 9 })), ["w"]);
  assert.deepEqual(ids(catalog.cardList({ order: "fresh", limit: 9, device: "tablet" })), ["t"]);
  assert.deepEqual(ids(catalog.searchKind({ kind: "pfp", limit: 9 })), ["p"]);
  assert.deepEqual(ids(catalog.searchKind({ kind: "banner", limit: 9 })), ["n"]);
  assert.equal(catalog.detail("p-slug", "wallpaper"), null);
  assert.equal(catalog.detail("p-slug", "pfp")?.row.id, "p");
});

test("search needs every word and ranks titles above tags", () => {
  const catalog = new GuestCatalog(data([
    item("tag", "City street", { tags: [0, 1] }), item("title", "Neon night drive", { tags: [2] }), item("half", "Neon sign"),
  ]));
  const search = (q: string) =>
    catalog.searchWallpapers({ q, device: "phone", sort: "trending", limit: 9, offset: 0 });
  assert.deepEqual(ids(search("neon night")), ["title", "tag"]);
  assert.deepEqual(ids(search("free wallpaper neon")), ["half", "title", "tag"].sort((a, b) => ids(search("neon")).indexOf(a) - ids(search("neon")).indexOf(b)));
  assert.deepEqual(search("zebra"), []);
});

test("similar wallpapers: shared tags and category count, the item itself does not", () => {
  const catalog = new GuestCatalog(data([
    item("me", "Red car", { tags: [0, 1] }), item("both", "Blue car", { tags: [0, 1] }),
    item("one", "Hero", { category: "anime", tags: [0] }), item("none", "Tree", { category: "anime" }),
  ]));
  const rows = catalog.similar({
    id: "me", categoryId: "cars", tags: ["neon", "night"], patterns: ["%car%"], keyword: "", device: "phone", limit: 9,
  });
  assert.deepEqual(rows.map((row) => [row.id, row.similarity_score]), [["both", 35 + 56 + 9], ["one", 28]]);
});

test("previous is the next newer item in the collection, next the older one", () => {
  const catalog = new GuestCatalog(data([
    item("old", "1", { published: 1 }), item("mid", "2", { published: 2 }), item("new", "3", { published: 3 }),
  ]));
  const side = catalog.neighbors({ id: "mid", categoryId: "cars", deviceType: "phone" });
  assert.deepEqual(side.map((row) => [row.side, row.id]), [["previous", "new"], ["next", "old"]]);
});

test("removed items answer gone, hidden categories stay hidden", () => {
  const catalog = new GuestCatalog(data([item("a", "Car")]));
  assert.equal(catalog.ref("old-page", "wallpaper")?.status, "removed");
  assert.equal(catalog.ref("a-slug", "wallpaper")?.status, "approved");
  assert.equal(catalog.ref("nope", "wallpaper"), null);
  assert.deepEqual(catalog.categories().map((row) => [row.id, row.cover_url]), [["cars", "https://cdn/a-t.webp"], ["anime", null]]);
  assert.deepEqual(catalog.redirect("/wallpaper/x"), { to_path: "/wallpaper/y", status: 301 });
});

test("like follows Postgres: %, _ and escapes", () => {
  assert.equal(likeTest("%50%%")("only 50 left"), true);
  assert.equal(likeTest("%a_b%")("xacbx"), true);
  assert.equal(likeTest("%a\\_b%")("acb"), false);
  assert.equal(likeTest("neon%")("a neon"), false);
  assert.equal(likeTest("%c++%")("c++ code"), true);
});

test("no secret setting is ever copied, and an empty catalogue is refused", () => {
  assert.deepEqual(GUEST_SETTINGS.filter((key) => /^r2_|secret|token|password|key/i.test(key)), []);
  assert.throws(() => new GuestCatalog(data([])));
});

test("the A to Z names hold every visible kind once, without videos or hidden collections", () => {
  const catalog = new GuestCatalog(data([
    item("w", "Wall"), item("p", "Face", { path: "/pfp/p-slug" }), item("n", "Strip", { path: "/banner/n-slug", device: "tablet" }),
    item("t", "Wide", { device: "tablet" }), item("v", "Clip", { format: "mp4" }), item("s", "Hidden", { category: "secret" }),
  ]));
  assert.deepEqual(
    catalog.nameRows().map((row) => [row.id, row.kind, row.category_slug]),
    [["w", "wallpaper", "cars"], ["p", "pfp", "cars"], ["n", "banner", "cars"], ["t", "wallpaper", "cars"]],
  );
});

test("following items go round the collection, so each is linked equally often", () => {
  const names = ["a", "b", "c", "d", "e", "f"];
  const catalog = new GuestCatalog(data([...names.map((id) => item(id, id)), item("x", "Other", { category: "anime" }), item("t", "Wide", { device: "tablet" })]));
  const from = (id: string) => ids(catalog.following({ id, categoryId: "cars", deviceType: "phone" }, 3));
  assert.deepEqual(from("f"), ["d", "c", "b"]);
  assert.deepEqual(from("b"), ["f", "e", "d"]);
  const counts = new Map<string, number>();
  for (const id of names) for (const to of from(id)) counts.set(to, (counts.get(to) ?? 0) + 1);
  assert.deepEqual(names.map((id) => counts.get(id)), [3, 3, 3, 3, 3, 3]);
  assert.deepEqual(from("missing"), []);
});
