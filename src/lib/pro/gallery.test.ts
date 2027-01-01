import assert from "node:assert/strict";
import { test } from "node:test";
import { EARLY_PACK, earlyPages, EMPTY_CATALOG, moreEarly, onePeek, proPageData, proTeasers, weeklyItem, type ProCatalog, type ProItem } from "./catalog.ts";
import { MemoryBucket } from "./fake-patreon.testkit.ts";
import { addEarly, dueForMove, dueToOpen, noteOpened, returnToGallery, settleGallery, type Gallery } from "./gallery.ts";
import { ProStore } from "./store.ts";

const FILES = ["originals/a.png", "previews/a.jpg", "thumbs/a.jpg"];

async function setUp(wallpapers = ["w1"]) {
  const open = new MemoryBucket();
  const closed = new MemoryBucket();
  const store = new ProStore(closed, "made-up-secret", "pro", 1);
  const hidden = new Set<string>();
  const gallery: Gallery = {
    hide: async (designs) => designs.forEach(({ from }) => hidden.add(from.wallpaperId)),
    show: async (designs) => designs.forEach(({ from }) => hidden.delete(from.wallpaperId)),
  };
  const items: ProItem[] = [];
  for (const wallpaperId of wallpapers) {
    const files = FILES.map((file) => file.replace("/a", `/${wallpaperId}`));
    for (const file of files) await open.put(file, `bytes of ${file}`, { httpMetadata: { contentType: "image/png" } });
    items.push({
      id: `design${wallpaperId}`, title: wallpaperId, width: 2160, height: 3840, bytes: 1, mime: "image/png", blur: "", addedAt: 1,
      from: { wallpaperId, path: `/wallpaper/${wallpaperId}`, files, moved: false },
    });
  }
  const save = (extra: Partial<ProCatalog>, published = true) =>
    store.changeCatalog(() => ({ ...EMPTY_CATALOG, packs: [{ id: "one", title: "One", about: "", published, createdAt: 1, items }], ...extra }));
  return { open, closed, store, hidden, gallery, save, item: items[0]! };
}

test("a picked wallpaper stays free until Pro is open and its pack is on", async () => {
  const { open, store, hidden, gallery, save } = await setUp();
  await settleGallery(store, open, gallery, await save({ open: false }));
  await settleGallery(store, open, gallery, await save({ open: true }, false));
  assert.equal(hidden.size, 0);
  assert.equal(open.files.size, 3);
});

test("then its public files are gone, and making it free again brings them back exactly", async () => {
  const { open, closed, store, hidden, gallery, save } = await setUp();
  const before = new Map([...open.files].map(([key, file]) => [key, new TextDecoder().decode(file.bytes)]));
  const moved = await settleGallery(store, open, gallery, await save({ open: true }));
  assert.equal(open.files.size, 0);
  assert.ok(hidden.has("w1"));
  const item = moved.packs[0]!.items[0]!;
  assert.equal(item.from!.moved, true);

  assert.equal((await returnToGallery(store, open, gallery, [item])).length, 1);
  const after = await store.catalog();
  assert.equal(hidden.size, 0);
  assert.equal(after.packs[0]!.items.length, 0);
  assert.deepEqual(new Map([...open.files].map(([key, file]) => [key, new TextDecoder().decode(file.bytes)])), before);
  assert.equal(open.files.get("originals/w1.png")!.http?.contentType, "image/png");
  assert.deepEqual([...closed.files.keys()], ["pro/catalog.json"]);
});

test("a change of mind before the move only takes it off the list", async () => {
  const { open, store, hidden, gallery, save, item } = await setUp();
  await save({ open: false });
  await returnToGallery(store, open, gallery, [item]);
  const after = await store.catalog();
  assert.equal(after.packs[0]!.items.length, 0);
  assert.equal(open.files.size, 3);
  assert.equal(hidden.size, 0);
});

test("one whose file can't be copied stays free, and the others still move", async () => {
  const { open, store, hidden, gallery, save } = await setUp(["w1", "w2", "w3", "w4"]);
  await open.delete("originals/w2.png");
  const next = await settleGallery(store, open, gallery, await save({ open: true }));
  assert.deepEqual([...hidden].sort(), ["w1", "w3", "w4"]);
  assert.equal(next.packs[0]!.items.find((item) => item.title === "w2")!.from!.moved, false);
  assert.ok(open.files.has("previews/w2.jpg"));
});

test("a move that broke off half way finishes on the next try", async () => {
  const { open, store, hidden, gallery, save } = await setUp();
  const catalog = await save({ open: true });
  await assert.rejects(settleGallery(store, open, { ...gallery, hide: async () => Promise.reject(new Error("asleep")) }, catalog));
  assert.equal(open.files.size, 3);
  await open.delete("thumbs/w1.jpg");
  const next = await settleGallery(store, open, gallery, catalog);
  assert.equal(next.packs[0]!.items[0]!.from!.moved, true);
  assert.ok(hidden.has("w1"));
});

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const now = Date.parse("2027-01-06T12:20:00Z");

function upload(name: string, at = now) {
  return {
    id: `early${name}`, title: name, named: true, width: 1440, height: 2560, bytes: 5, mime: "image/png", blur: "", marked: `https://cdn.example/pro/${name}.jpg`, addedAt: at,
    page: { about: "A line.", alt: name, seoTitle: "", keyword: "", device: "phone", category: { id: "c", name: "Dark", slug: "dark" } },
    from: { wallpaperId: name, path: `/wallpaper/${name}`, files: [`originals/${name}.png`, `previews/${name}.jpg`, `thumbs/${name}.jpg`], moved: false },
  };
}

test("while Pro is closed, or has nothing to show, a new upload belongs to everyone", async () => {
  const { store, save } = await setUp();
  await save({ open: false });
  assert.equal(await addEarly(store, upload("n1"), now), null);
  await save({ open: true }, false);
  assert.equal(await addEarly(store, upload("n1"), now), null);
  assert.equal((await store.catalog()).packs.some((pack) => pack.id === EARLY_PACK), false);
});

test("while it is open, members have it first, and it opens by itself on its day", async () => {
  const { open, store, hidden, gallery, save } = await setUp();
  await save({ open: true });
  hidden.add("n1");
  const files = new Set(open.files.keys());
  const catalog = (await addEarly(store, upload("n1"), now))!;
  const opensAt = Date.parse("2027-01-09T13:00:00Z"); // on the hour, never short of three days
  const item = catalog.packs.find((pack) => pack.id === EARLY_PACK)!.items[0]!;
  assert.equal(item.opensAt, opensAt);
  await addEarly(store, upload("n1"), now + HOUR);
  assert.equal((await store.catalog()).packs.find((pack) => pack.id === EARLY_PACK)!.items.length, 1, "sent twice, added once");

  assert.ok(!dueForMove(catalog).some(({ id }) => id === item.id), "its files stay where they are");
  assert.notEqual(weeklyItem(catalog, now)!.id, item.id, "never the week's free one");
  assert.equal(proPageData(catalog, now)!.packs[0]!.id, EARLY_PACK);
  assert.equal(earlyPages(catalog)[0]!.path, "/wallpaper/n1");

  assert.deepEqual(dueToOpen(catalog, opensAt - 1), []);
  const due = dueToOpen(catalog, opensAt);
  assert.deepEqual(due.map(({ id }) => id), [item.id]);
  await noteOpened(store, due, opensAt);
  await returnToGallery(store, open, gallery, due);
  assert.ok(!hidden.has("n1"));
  const after = await store.catalog();
  assert.deepEqual(dueToOpen(after, opensAt + 30 * DAY), []);
  assert.deepEqual(new Set(open.files.keys()), files, "nothing was copied or deleted");
  // Its page stays until every copy of the gallery has it.
  assert.equal(earlyPages(after)[0]!.opening, true);
});

test("closing Pro, or switching its only pack off, opens every early one", async () => {
  const { store, save } = await setUp();
  await save({ open: true });
  await addEarly(store, upload("n1"), now);
  const catalog = (await addEarly(store, upload("n2"), now + 1))!;
  assert.equal(dueToOpen(catalog, now).length, 0);
  assert.equal(dueToOpen({ ...catalog, open: false }, now).length, 2);
  assert.equal(dueToOpen({ ...catalog, packs: catalog.packs.map((pack) => (pack.id === "one" ? { ...pack, published: false } : pack)) }, now).length, 2);
  assert.deepEqual(earlyPages({ ...catalog, open: false }), []);
});

test("a design in a pack never opens by itself, whatever its record says", async () => {
  const { store, save } = await setUp();
  await save({ open: true });
  const catalog = (await addEarly(store, upload("n1"), now))!;
  const odd = { ...catalog, packs: catalog.packs.map((pack) => (pack.id === EARLY_PACK ? pack : { ...pack, items: pack.items.map((item) => ({ ...item, opensAt: 1 })) })) };
  assert.deepEqual(dueToOpen(odd, now + 30 * DAY).map(({ id }) => id), ["earlyn1"]);
  assert.deepEqual(dueToOpen({ ...odd, open: false }, now).map(({ id }) => id), ["earlyn1"]);
});

test("the small marked picture of an opened one goes a few hours later", async () => {
  const { store, save } = await setUp();
  await save({ open: true });
  const one = { ...upload("n1"), opensAt: now };
  const two = { ...upload("n2"), opensAt: now + 3 * HOUR };
  assert.deepEqual((await noteOpened(store, [one], now)).spent, []);
  const { catalog, spent } = await noteOpened(store, [two], now + 3 * HOUR);
  assert.deepEqual(spent.map(({ id }) => id), ["earlyn1"]);
  assert.deepEqual(catalog.opened!.map(({ id }) => id), ["earlyn2"]);
  // An old link says where it went, and a design that is nowhere is simply gone.
  assert.deepEqual(onePeek(catalog, "earlyn2"), { free: { title: two.title, path: two.from!.path } });
  assert.equal(onePeek(catalog, "earlyn1"), null);
});

test("a bulk upload saves four at a time and loses none", async () => {
  const { store, save } = await setUp();
  await save({ open: true });
  for (let at = 0; at < 24; at += 4) {
    const added = await Promise.all([0, 1, 2, 3].map((lane) => addEarly(store, upload(`b${at + lane}`, now + at + lane), now)));
    assert.ok(added.every(Boolean));
  }
  const catalog = await store.catalog();
  assert.equal(catalog.packs.find((pack) => pack.id === EARLY_PACK)!.items.length, 24);

  const page = proPageData(catalog, now)!.packs[0]!;
  assert.deepEqual([page.items.length, page.total, page.items[0]!.title], [10, 24, "b23"]);
  assert.equal(moreEarly(catalog, 10).length, 14);
  const old = onePeek(catalog, "earlyb0");
  assert.ok(old && "item" in old && old.pack === "Early access");
  // Three tiles in the gallery at most, and the packs keep their share of them.
  const { locked } = proTeasers({ ...catalog, packs: catalog.packs.map((pack) => (pack.id === "one" ? { ...pack, items: ["p1", "p2"].map((id) => ({ ...pack.items[0]!, id })) } : pack)) }, now)!;
  assert.deepEqual(locked.map(({ id }) => id.startsWith("early")), [true, false, true]);
});

test("designs on someone's boards are kept beside their membership, and an emptied list leaves nothing behind", async () => {
  const bucket = new MemoryBucket();
  const store = new ProStore(bucket, "pro");
  assert.deepEqual(await store.saved("me"), {});
  await store.changeSaved("me", (now) => ({ ...now, board: ["b", ...(now.board ?? [])] }));
  await store.changeSaved("me", (now) => ({ ...now, board: ["a", ...(now.board ?? [])], other: ["c"] }));
  assert.deepEqual(await store.saved("me"), { board: ["a", "b"], other: ["c"] });
  assert.deepEqual(await store.saved("you"), {});
  // Their own record going doesn't touch it, and deleting the account does.
  await store.forget("me");
  assert.deepEqual(Object.keys(await store.saved("me")), ["board", "other"]);
  await store.changeSaved("me", () => ({}));
  assert.equal(bucket.files.size, 0);
});
