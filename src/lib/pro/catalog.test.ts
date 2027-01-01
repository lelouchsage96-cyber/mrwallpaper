import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryBucket } from "./fake-patreon.testkit.ts";
import { ProStore } from "./store.ts";
import {
  downloadName,
  EMPTY_CATALOG,
  moreEarly,
  proPageData,
  proTeasers,
  safeJoinUrl,
  sniffImage,
  validBlur,
  weeklyItem,
  weekNumber,
  weekStart,
  type ProCatalog,
  type ProItem,
} from "./catalog.ts";

const NOW = Date.parse("2027-01-06T12:00:00Z"); // a Wednesday
const DAY = 24 * 60 * 60_000;
const BLUR = `data:image/jpeg;base64,${"A".repeat(80)}`;
const item = (id: string, daysAgo: number, extra: Partial<ProItem> = {}): ProItem => ({
  id, title: `Design ${id}`, width: 2160, height: 3840, bytes: 5_000_000, mime: "image/png", blur: BLUR, addedAt: NOW - daysAgo * DAY, ...extra,
});
const catalog = (extra: Partial<ProCatalog> = {}): ProCatalog => ({
  ...EMPTY_CATALOG,
  open: true,
  joinUrl: "https://www.patreon.com/made_up_page",
  packs: [
    { id: "one", title: "One", about: "", published: true, createdAt: 1, items: [item("a", 30), item("b", 29), item("c", 28)] },
    { id: "two", title: "Two", about: "", published: true, createdAt: 2, items: [item("d", 20), item("e", 20)] },
    { id: "draft", title: "Draft", about: "", published: false, createdAt: 3, items: [item("z", 40)] },
  ],
  ...extra,
});

test("a week starts on Monday at midnight in Nepal", () => {
  const start = weekStart(weekNumber(NOW));
  assert.equal(new Date(start).toISOString(), "2027-01-03T18:15:00.000Z");
  assert.equal(weekNumber(start), weekNumber(NOW));
  assert.equal(weekNumber(start - 1), weekNumber(NOW) - 1);
});

test("each week has one free design and every design gets its turn", () => {
  const seen = new Set<string>();
  for (let week = 0; week < 5; week += 1) seen.add(weeklyItem(catalog(), NOW + week * 7 * DAY)!.id);
  assert.deepEqual([...seen].sort(), ["a", "b", "c", "d", "e"]);
});

test("the admin's pick counts for its own week only, and never a draft", () => {
  const week = weekNumber(NOW);
  assert.equal(weeklyItem(catalog({ weekly: { week, itemId: "e" } }), NOW)!.id, "e");
  assert.equal(weeklyItem(catalog({ weekly: { week: week - 1, itemId: "e" } }), NOW)!.id, weeklyItem(catalog(), NOW)!.id);
  assert.notEqual(weeklyItem(catalog({ weekly: { week, itemId: "z" } }), NOW)!.id, "z");
});

test("adding a pack during the week does not change that week's free design", () => {
  const before = weeklyItem(catalog(), NOW)!.id;
  const more = catalog();
  more.packs.push({ id: "new", title: "New", about: "", published: true, createdAt: 9, items: [item("n1", 1), item("n2", 0)] });
  assert.equal(weeklyItem(more, NOW)!.id, before);
});

test("nothing shows while Pro is closed or empty", () => {
  for (const closed of [null, catalog({ open: false }), catalog({ packs: [] })]) {
    assert.equal(proTeasers(closed, NOW), null);
    assert.equal(proPageData(closed, NOW), null);
  }
});

test("the gallery gets a few locked designs, never the free one or a wide one", () => {
  const wide = catalog();
  wide.packs[1]!.items.unshift(item("wide", 20, { width: 3840, height: 2160 }));
  const { free, locked } = proTeasers(wide, NOW)!;
  assert.equal(locked.length, 3);
  assert.ok(!locked.some((entry) => entry.id === free.id || entry.id === "wide"));
});

test("a visitor's page holds no way to a locked file, only its small marked one", () => {
  const page = proPageData(catalog(), NOW)!;
  assert.deepEqual(page.packs.map((pack) => pack.id), ["two", "one"]);
  assert.deepEqual(Object.keys(page.packs[0]!.items[0]!).sort(), ["blur", "height", "id", "marked", "opensAt", "path", "title", "width"]);
  assert.ok(!JSON.stringify(page).includes('"z"'));
});

test("the join button only ever leads to Patreon", () => {
  assert.equal(safeJoinUrl("https://www.patreon.com/c/made_up"), "https://www.patreon.com/c/made_up");
  for (const bad of ["http://patreon.com/a", "https://patreon.com.evil.test/a", "javascript:alert(1)", "https://x@patreon.com/a", ""]) {
    assert.equal(safeJoinUrl(bad), "");
  }
});

test("only real, small pictures are taken", () => {
  assert.equal(validBlur(BLUR), true);
  assert.equal(validBlur("https://example.com/a.jpg"), false);
  assert.equal(validBlur(`data:image/svg+xml;base64,${"A".repeat(80)}`), false);
  assert.equal(validBlur(`data:image/jpeg;base64,${"A".repeat(9000)}`), false);
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(sniffImage(new TextEncoder().encode("RIFF1234WEBPVP8 ")), "image/webp");
  assert.equal(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>")), null);
});

test("a download gets a readable name", () => {
  assert.equal(downloadName({ title: "Violet Dunes: Night é", mime: "image/png" }), "violet-dunes-night-e-mrwallpaper-pro.png");
  assert.equal(downloadName({ title: "夜", mime: "image/jpeg" }), "mrwallpaper-pro.jpg");
});

test("saves that come too fast for storage are tried again, and each keeps its own change", async () => {
  const bucket = new MemoryBucket();
  const store = new ProStore(bucket, "made-up-secret", "pro", 1);
  await store.changeCatalog(() => catalog({ packs: [{ id: "one", title: "New pack", about: "", published: false, createdAt: 1, items: [] }] }));
  const put = bucket.put.bind(bucket);
  let refused = 0;
  bucket.put = async (...args) => {
    if (refused < 2) {
      refused += 1;
      throw new Error("429: too many writes to one file");
    }
    return put(...args);
  };
  const edit = (change: object) =>
    store.changeCatalog((now) => ({ ...now, packs: now.packs.map((pack) => ({ ...pack, ...change })) }));
  await Promise.all([edit({ title: "Night Shapes" }), edit({ published: true })]);
  const [pack] = (await store.catalog()).packs;
  assert.deepEqual([pack!.title, pack!.published], ["Night Shapes", true]);
});

test("an early wallpaper with a swear word comes after the others, and none is left out", () => {
  const early = [item("new", 0, { title: "FUCK THEM", opensAt: NOW + DAY }), item("mid", 1, { opensAt: NOW + DAY }), item("old", 2, { opensAt: NOW + DAY })];
  const now = catalog();
  now.packs.push({ id: "early", title: "Early access", about: "", published: true, createdAt: 4, items: early });
  assert.deepEqual(proPageData(now, NOW)!.packs[0]!.items.map(({ id }) => id), ["mid", "old", "new"]);
  assert.deepEqual(moreEarly(now, 1).map(({ id }) => id), ["old", "new"]);
  assert.equal(proTeasers(now, NOW)!.locked[0]!.id, "mid");
});
