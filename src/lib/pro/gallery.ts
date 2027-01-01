import { EARLY_PACK, earlyUntil, emptyEarlyPack, isShowing, publishedPacks, type ProCatalog, type ProItem, type ProOrigin } from "./catalog.ts";
import type { ProBucket, ProStore } from "./store.ts";

/**
 * Moving wallpapers between the free gallery and Pro.
 *
 * Choosing "Pro" for a wallpaper copies it into a pack straight away, but it
 * stays free in the gallery until visitors can really open that pack. Then its
 * public files are locked away, the gallery drops it, and its old page leads to
 * the design on the Pro page. Everything needed to undo that is kept.
 *
 * Early access is the other way round: a new upload is saved whole but left out
 * of the gallery, and on its day the gallery takes it in. No file is moved for it.
 */

type FromGallery = ProItem & { from: ProOrigin };
const fromGallery = (item: ProItem): item is FromGallery => item.from !== undefined;

/** The few changes the gallery itself needs. Kept apart, so the moves can be tried without a database. */
export type Gallery = {
  /** Takes the wallpapers out of the gallery and sends their old pages to the designs. */
  hide(designs: FromGallery[]): Promise<void>;
  /** Puts them in the gallery and gives their pages back to them. */
  show(designs: FromGallery[]): Promise<void>;
};

const shelfKey = (wallpaperId: string, index: number) => `gallery/${wallpaperId}/${index}`;

async function copy(from: ProBucket, fromKey: string, to: ProBucket, toKey: string): Promise<boolean> {
  const file = await from.get(fromKey);
  if (!file) return false;
  const saved = await to.put(toKey, await new Response(file.body).arrayBuffer(), { httpMetadata: file.httpMetadata });
  return saved !== null;
}

/** Does `work` for three at a time, since full-size files are held in memory meanwhile, and returns those it worked for. */
async function eachThatWorks<T>(list: T[], work: (one: T) => Promise<boolean>): Promise<T[]> {
  const done: T[] = [];
  for (let at = 0; at < list.length; at += 3) {
    const batch = list.slice(at, at + 3);
    const worked = await Promise.all(batch.map((one) => work(one).catch(() => false)));
    done.push(...batch.filter((_, index) => worked[index]));
  }
  return done;
}

/** The picks that visitors can open by now but that are still free in the gallery. */
export function dueForMove(catalog: ProCatalog): FromGallery[] {
  if (!catalog.open) return [];
  return publishedPacks(catalog)
    .flatMap((pack) => pack.items)
    .filter(fromGallery)
    .filter((item) => !item.from.moved && item.opensAt === undefined);
}

/** Finishes the move of every pick that is due. Safe to run again after a failure. */
export async function settleGallery(store: ProStore, open: ProBucket, gallery: Gallery, catalog: ProCatalog): Promise<ProCatalog> {
  const shelf = store.shelf();
  // Nothing is taken away unless every file's copy is safe, now or from an
  // earlier try. One that can't be copied stays free until the next change.
  const due = await eachThatWorks(dueForMove(catalog), async ({ from }) => {
    for (const [index, key] of from.files.entries()) {
      const safe = shelfKey(from.wallpaperId, index);
      if (!(await copy(open, key, shelf, safe)) && !(await shelf.get(safe))) return false;
    }
    return true;
  });
  if (due.length === 0) return catalog;
  await gallery.hide(due);
  await open.delete(due.flatMap(({ from }) => from.files));
  const moved = new Set(due.map((item) => item.id));
  return store.changeCatalog((now) => ({
    ...now,
    packs: now.packs.map((pack) => ({
      ...pack,
      items: pack.items.map((item) => (moved.has(item.id) && item.from ? { ...item, from: { ...item.from, moved: true } } : item)),
    })),
  }));
}

/** Early ones whose day has come. All of them once Pro is closed, since nothing may stay locked behind a page that is gone. */
export function dueToOpen(catalog: ProCatalog, now: number): ProItem[] {
  const closed = !isShowing(catalog);
  // From the early list alone: a design in a pack stays with members, whatever its record says.
  return (catalog.packs.find((pack) => pack.id === EARLY_PACK)?.items ?? []).filter((item) => item.opensAt !== undefined && (closed || item.opensAt <= now));
}

/**
 * Gives a new upload to members first. Null when Pro is closed by now, and then
 * it belongs to everyone. Sending the same one twice adds it once.
 */
export async function addEarly(store: ProStore, item: ProItem & { from: ProOrigin }, now: number): Promise<ProCatalog | null> {
  let added = false;
  const next = await store.changeCatalog((catalog) => {
    added = isShowing(catalog);
    if (!added || catalog.packs.some((pack) => pack.items.some((entry) => entry.from?.wallpaperId === item.from.wallpaperId))) return catalog;
    const pack = catalog.packs.find((entry) => entry.id === EARLY_PACK) ?? emptyEarlyPack();
    return {
      ...catalog,
      packs: [...catalog.packs.filter((entry) => entry !== pack), { ...pack, items: [...pack.items, { ...item, opensAt: earlyUntil(catalog, now) }] }],
    };
  });
  return added ? next : null;
}

/** How long a page that just opened can lean on its early one. */
const LEAN = 2 * 60 * 60_000;

/** Takes opened ones off the early list, and returns those whose small marked picture nobody needs any more. */
export async function noteOpened(store: ProStore, items: ProItem[], now: number): Promise<{ catalog: ProCatalog; spent: ProItem[] }> {
  let spent: ProItem[] = [];
  const ids = new Set(items.map((item) => item.id));
  const catalog = await store.changeCatalog((current) => {
    const before = (current.opened ?? []).filter((item) => !ids.has(item.id));
    spent = before.filter((item) => now - item.openedAt > LEAN);
    return { ...current, opened: [...before.filter((item) => now - item.openedAt <= LEAN), ...items.map((item) => ({ ...item, openedAt: now }))] };
  });
  return { catalog, spent };
}

/**
 * Makes wallpapers free for everyone, files and pages included. They leave Pro.
 * Returns the ones that made it: a file that can't be put back keeps its design where it is.
 */
export async function returnToGallery(store: ProStore, open: ProBucket, gallery: Gallery, items: ProItem[]): Promise<ProItem[]> {
  const shelf = store.shelf();
  const back = await eachThatWorks(items.filter(fromGallery), async ({ from }) => {
    if (!from.moved) return true;
    for (const [index, key] of from.files.entries()) {
      // An earlier try may have put it back already.
      if (!(await copy(shelf, shelfKey(from.wallpaperId, index), open, key)) && !(await open.get(key))) return false;
    }
    return true;
  });
  // One that never left the gallery only comes off the list. An early one isn't in it yet.
  const hidden = back.filter((item) => item.from.moved || item.opensAt !== undefined);
  if (hidden.length > 0) await gallery.show(hidden);
  if (back.length > 0) await dropItems(store, back.map((item) => item.id));
  const copies = back.filter((item) => item.opensAt === undefined).flatMap(({ from }) => from.files.map((_, index) => shelfKey(from.wallpaperId, index)));
  if (copies.length > 0) await shelf.delete(copies);
  return back;
}

/** Takes designs out of their packs and out of the week's pick. */
export function dropItems(store: ProStore, ids: string[]): Promise<ProCatalog> {
  const gone = new Set(ids);
  return store.changeCatalog((catalog) => ({
    ...catalog,
    weekly: catalog.weekly && gone.has(catalog.weekly.itemId) ? null : catalog.weekly,
    packs: catalog.packs.map((pack) => ({ ...pack, items: pack.items.filter((item) => !gone.has(item.id)) })),
  }));
}
