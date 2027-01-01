import { publishedPacks, type ProCatalog, type ProItem, type ProOrigin } from "./catalog.ts";
import type { ProBucket, ProStore } from "./store.ts";

/**
 * Moving wallpapers between the free gallery and Pro.
 *
 * Choosing "Pro" for a wallpaper copies it into a pack straight away, but it
 * stays free in the gallery until visitors can really open that pack. Then its
 * public files are locked away, the gallery drops it, and its old page leads to
 * the design on the Pro page. Everything needed to undo that is kept.
 */

/** The few changes the gallery itself needs. Kept apart, so the moves can be tried without a database. */
export type Gallery = {
  /** Takes the wallpapers out of the gallery and sends their old pages to the designs. */
  hide(designs: Array<{ id: string; from: ProOrigin }>): Promise<void>;
  /** Puts one back and gives its page back to it. */
  show(design: { id: string; from: ProOrigin }): Promise<void>;
};

const shelfKey = (wallpaperId: string, index: number) => `gallery/${wallpaperId}/${index}`;

async function copy(from: ProBucket, fromKey: string, to: ProBucket, toKey: string): Promise<boolean> {
  const file = await from.get(fromKey);
  if (!file) return false;
  const saved = await to.put(toKey, await new Response(file.body).arrayBuffer(), { httpMetadata: file.httpMetadata });
  return saved !== null;
}

/** A few at a time: full-size files are held in memory while they are copied. */
function inThrees<T>(list: T[]): T[][] {
  return Array.from({ length: Math.ceil(list.length / 3) }, (_, index) => list.slice(index * 3, index * 3 + 3));
}

/** The picks that visitors can open by now but that are still free in the gallery. */
export function dueForMove(catalog: ProCatalog): Array<ProItem & { from: ProOrigin }> {
  if (!catalog.open) return [];
  return publishedPacks(catalog)
    .flatMap((pack) => pack.items)
    .filter((item): item is ProItem & { from: ProOrigin } => item.from?.moved === false);
}

/** Finishes the move of every pick that is due. Safe to run again after a failure. */
export async function settleGallery(store: ProStore, open: ProBucket, gallery: Gallery, catalog: ProCatalog): Promise<ProCatalog> {
  const shelf = store.shelf();
  /** Nothing is taken away unless every file's copy is safe, now or from an earlier try. */
  const keep = async ({ from }: { from: ProOrigin }): Promise<boolean> => {
    for (const [index, key] of from.files.entries()) {
      const safe = shelfKey(from.wallpaperId, index);
      if (!(await copy(open, key, shelf, safe)) && !(await shelf.get(safe))) return false;
    }
    return true;
  };
  const due: ReturnType<typeof dueForMove> = [];
  for (const batch of inThrees(dueForMove(catalog))) {
    const kept = await Promise.all(batch.map((item) => keep(item).catch(() => false)));
    due.push(...batch.filter((_, index) => kept[index]));
  }
  // One that can't be copied stays free, and the next change tries it again.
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

/** Makes one wallpaper free again, files and page included. The design leaves Pro. */
export async function returnToGallery(store: ProStore, open: ProBucket, gallery: Gallery, item: ProItem): Promise<ProCatalog> {
  const { from } = item;
  if (!from) throw new Error("pro: not from the gallery");
  const shelf = store.shelf();
  if (from.moved) {
    for (const [index, key] of from.files.entries()) {
      if (!(await copy(shelf, shelfKey(from.wallpaperId, index), open, key))) throw new Error(`pro: ${key} can't be put back`);
    }
    await gallery.show({ id: item.id, from });
  }
  const next = await dropItem(store, item.id);
  await shelf.delete(from.files.map((_, index) => shelfKey(from.wallpaperId, index)));
  return next;
}

/** Takes a design out of its pack and out of the week's pick. */
export function dropItem(store: ProStore, id: string): Promise<ProCatalog> {
  return store.changeCatalog((catalog) => ({
    ...catalog,
    weekly: catalog.weekly?.itemId === id ? null : catalog.weekly,
    packs: catalog.packs.map((pack) => ({ ...pack, items: pack.items.filter((item) => item.id !== id) })),
  }));
}
