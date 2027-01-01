import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_CATALOG, type ProCatalog, type ProItem } from "./catalog.ts";
import { MemoryBucket } from "./fake-patreon.testkit.ts";
import { returnToGallery, settleGallery, type Gallery } from "./gallery.ts";
import { ProStore } from "./store.ts";

const FILES = ["originals/a.png", "previews/a.jpg", "thumbs/a.jpg"];

async function setUp(wallpapers = ["w1"]) {
  const open = new MemoryBucket();
  const closed = new MemoryBucket();
  const store = new ProStore(closed, "made-up-secret");
  const hidden = new Set<string>();
  const gallery: Gallery = {
    hide: async (designs) => designs.forEach(({ from }) => hidden.add(from.wallpaperId)),
    show: async ({ from }) => void hidden.delete(from.wallpaperId),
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

  const after = await returnToGallery(store, open, gallery, item);
  assert.equal(hidden.size, 0);
  assert.equal(after.packs[0]!.items.length, 0);
  assert.deepEqual(new Map([...open.files].map(([key, file]) => [key, new TextDecoder().decode(file.bytes)])), before);
  assert.equal(open.files.get("originals/w1.png")!.http?.contentType, "image/png");
  assert.deepEqual([...closed.files.keys()], ["pro/catalog.json"]);
});

test("a change of mind before the move only takes it off the list", async () => {
  const { open, store, hidden, gallery, save, item } = await setUp();
  await save({ open: false });
  const after = await returnToGallery(store, open, gallery, item);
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
