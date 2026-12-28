/**
 * Builds the "keep browsing" sections under a wallpaper: similar (tags and
 * category), more from the same category, and related wallpapers from the
 * categories the similar ones point to. Each wallpaper appears once.
 *
 * Kept free of `@/` imports so it runs under
 * `node --experimental-strip-types --test` without a bundler.
 */

type Card = { id: string; categoryId: string; categoryName: string; categorySlug: string };

/**
 * Other categories that the tag-matched wallpapers come from, most frequent
 * first. These are what "related" means here: a sunset in Nature that shares
 * tags with a sunset in Aesthetic.
 */
export function relatedCategoriesFrom<C extends Card>(
  similar: readonly C[],
  currentCategoryId: string,
  max = 3,
): Array<{ id: string; name: string; slug: string }> {
  const counts = new Map<string, { id: string; name: string; slug: string; count: number; first: number }>();
  similar.forEach((card, index) => {
    if (card.categoryId === currentCategoryId) return;
    const entry = counts.get(card.categoryId);
    if (entry) entry.count += 1;
    else counts.set(card.categoryId, { id: card.categoryId, name: card.categoryName, slug: card.categorySlug, count: 1, first: index });
  });
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, Math.max(0, max))
    .map(({ id, name, slug }) => ({ id, name, slug }));
}

export function buildRelatedSections<C extends { id: string }>(opts: {
  currentId: string;
  similar: readonly C[];
  sameCategory: readonly C[];
  /**
   * Same-category items that follow this one in the collection. They fill half
   * of the strip, because with trending items alone about 100 designs received
   * half of all links between pages, and the rest were hard to come across.
   */
  lessSeen?: readonly C[];
  relatedCategories: readonly C[];
  limits?: { similar?: number; sameCategory?: number; related?: number };
}): { similar: C[]; sameCategory: C[]; related: C[] } {
  const seen = new Set<string>([opts.currentId]);
  const take = (items: readonly C[], count: number) => {
    const out: C[] = [];
    for (const item of items) {
      if (out.length >= count) break;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  };
  const similar = take(opts.similar, opts.limits?.similar ?? 12);
  const size = opts.limits?.sameCategory ?? 8;
  const lessSeen = take(opts.lessSeen ?? [], Math.floor(size / 2));
  return {
    similar,
    sameCategory: [...take(opts.sameCategory, size - lessSeen.length), ...lessSeen],
    related: take(opts.relatedCategories, opts.limits?.related ?? 8),
  };
}
