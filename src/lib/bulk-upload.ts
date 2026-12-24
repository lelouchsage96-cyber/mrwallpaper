/** Rules and helpers for the admin's bulk upload page, kept free of the DOM so they can be tested. */

/** Pictures in one batch. Each stays on the admin's disk; only small previews sit in memory. */
export const MAX_BATCH = 100;
/** Pictures published at the same time. */
export const PUBLISH_AT_ONCE = 4;
/** AI texts requested at the same time. */
export const SEO_AT_ONCE = 4;
/** Pictures opened at the same time, and the most pixels held decoded at once (4 bytes each). */
export const PREPARE_AT_ONCE = 3;
export const PREPARE_PIXELS = 80_000_000;
/** Assumed for a picture whose size can't be read from its first bytes. */
export const UNKNOWN_PIXELS = 40_000_000;

/** Run `work` over `items`, at most `limit` at a time and in order. One failure never stops the rest. */
export async function runPool<T>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<unknown>,
): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        await work(items[index], index);
      } catch (err) {
        console.error("[bulk-upload]", err);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}

/** Holds work back while `total` is in use. Something bigger than the total runs alone. First come, first served. */
export function createBudget(total: number) {
  let used = 0;
  const waiting: Array<{ need: number; go: () => void }> = [];
  const drain = () => {
    while (waiting.length && (used === 0 || used + waiting[0].need <= total)) {
      const { need, go } = waiting.shift()!;
      used += need;
      go();
    }
  };
  return async function take(need: number): Promise<() => void> {
    await new Promise<void>((go) => {
      waiting.push({ need, go });
      drain();
    });
    let released = false;
    return () => {
      if (released) return;
      released = true;
      used -= need;
      drain();
    };
  };
}

export const SEO_TOO_SIMILAR = 0.8;

export function wordSet(value: string): Set<string> {
  return new Set(
    value.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((word) => word.length > 2),
  );
}

export function setSimilarity(left: Set<string>, right: Set<string>): number {
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return (2 * shared) / (left.size + right.size);
}

export function wordSimilarity(a: string, b: string): number {
  return setSimilarity(wordSet(a), wordSet(b));
}

export type SeoText = { id: string; title: string; primaryKeyword: string; contentType: string };

/**
 * Items whose title or keyword repeats something already published, or an
 * earlier item of the same batch. Each kind (wallpaper, PFP, banner) is
 * compared with its own kind only. Returns one message per clashing item.
 */
export function findSeoConflicts(items: readonly SeoText[], published: readonly SeoText[]): Record<string, string> {
  const prepare = (entry: SeoText) => ({
    ...entry,
    titleWords: wordSet(entry.title),
    keywordWords: wordSet(entry.primaryKeyword),
  });
  const known = published.map((entry) => ({ ...prepare(entry), inBatch: false }));
  const conflicts: Record<string, string> = {};
  for (const item of items) {
    const mine = prepare(item);
    const same = known.filter((entry) => entry.contentType === item.contentType && entry.id !== item.id);
    const where = (inBatch: boolean) => (inBatch ? " in this batch" : "");
    const keyword = same.find((entry) => setSimilarity(mine.keywordWords, entry.keywordWords) >= SEO_TOO_SIMILAR);
    const title = same.find((entry) => setSimilarity(mine.titleWords, entry.titleWords) >= SEO_TOO_SIMILAR);
    if (keyword) {
      conflicts[item.id] = `Primary keyword is very similar to “${keyword.primaryKeyword}”${where(keyword.inBatch)}.`;
    } else if (title) {
      conflicts[item.id] = `Title is very similar to “${title.title}”${where(title.inBatch)}.`;
    } else {
      known.push({ ...mine, inBatch: true });
    }
  }
  return conflicts;
}
