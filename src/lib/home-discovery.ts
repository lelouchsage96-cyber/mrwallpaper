/**
 * Selection rules for the public homepage's discovery sections: which
 * wallpapers are "featured", which categories count as "popular", and the
 * extra entry points under "More ways to discover".
 *
 * Kept free of `@/` imports and server code so it runs under
 * `node --experimental-strip-types --test` without a bundler.
 */

/** Per-category numbers computed by `fetchCategoryStats` in `queries.ts`. */
export type CategoryStat = {
  categoryId: string;
  /** Approved, still wallpapers in the category (no PFPs, banners or video). */
  wallpaperCount: number;
  /** Downloads of those wallpapers in the trailing 30 days. */
  recentDownloads: number;
};

/**
 * Minimum size for a category to be promoted as "popular". Matches
 * `MIN_INDEXABLE_CATEGORY_SIZE`, so the homepage never pushes visitors (or
 * crawlers) towards a thin, noindex category page.
 */
export const MIN_POPULAR_CATEGORY_SIZE = 8;

/**
 * Used when there are no stats at all (a cold database, or the stats query
 * failed): the hand-picked order the homepage shipped with before.
 */
export const FALLBACK_POPULAR_CATEGORY_SLUGS = [
  "motivational",
  "bible-verse",
  "aesthetic",
  "amoled",
  "minimal",
  "anime",
] as const;

/**
 * Rank categories by downloads in the last 30 days, then by size, then by
 * their editorial order. Categories too small to be worth a visit are skipped.
 * With no download data at all, falls back to the hand-picked slugs so the
 * section never comes up empty or ordered at random.
 */
export function rankPopularCategories<C extends { id: string; slug: string; sortOrder: number }>(
  categories: readonly C[],
  stats: readonly CategoryStat[],
  limit: number,
): Array<{ category: C; wallpaperCount: number; recentDownloads: number }> {
  const byId = new Map(stats.map((stat) => [stat.categoryId, stat] as const));
  const hasDownloads = stats.some((stat) => stat.recentDownloads > 0);
  const handPicked = (respectSize: boolean) => {
    const bySlug = new Map(categories.map((category) => [category.slug, category] as const));
    return FALLBACK_POPULAR_CATEGORY_SLUGS.flatMap((slug) => {
      const category = bySlug.get(slug);
      if (!category) return [];
      const stat = byId.get(category.id);
      if (respectSize && (stat?.wallpaperCount ?? 0) < MIN_POPULAR_CATEGORY_SIZE) return [];
      return [{ category, wallpaperCount: stat?.wallpaperCount ?? 0, recentDownloads: stat?.recentDownloads ?? 0 }];
    }).slice(0, Math.max(0, limit));
  };

  const ranked = !hasDownloads
    ? // With stats present, still respect the size rule; without any, trust the list.
      handPicked(stats.length > 0)
    : categories
        .map((category) => {
          const stat = byId.get(category.id);
          return {
            category,
            wallpaperCount: stat?.wallpaperCount ?? 0,
            recentDownloads: stat?.recentDownloads ?? 0,
          };
        })
        .filter((item) => item.wallpaperCount >= MIN_POPULAR_CATEGORY_SIZE)
        .sort(
          (a, b) =>
            b.recentDownloads - a.recentDownloads ||
            b.wallpaperCount - a.wallpaperCount ||
            a.category.sortOrder - b.category.sortOrder,
        )
        .slice(0, Math.max(0, limit));
  // Never leave the section empty: a tiny catalogue still gets the hand-picked list.
  return ranked.length > 0 ? ranked : handPicked(false);
}

/**
 * Featured picks: the editors' choice list first, in its curated order, topped
 * up with the most-loved wallpapers so the section is always full. Anything in
 * `exclude` (for example the Wallpaper of the Day) is skipped, and nothing
 * appears twice.
 */
export function pickFeatured<W extends { id: string }>(
  editors: readonly W[],
  loved: readonly W[],
  limit: number,
  exclude: ReadonlySet<string> = new Set(),
): { items: W[]; editorIds: Set<string> } {
  const seen = new Set(exclude);
  const items: W[] = [];
  const editorIds = new Set<string>();
  for (const [list, fromEditors] of [
    [editors, true],
    [loved, false],
  ] as const) {
    for (const item of list) {
      if (items.length >= limit) break;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
      if (fromEditors) editorIds.add(item.id);
    }
  }
  return { items, editorIds };
}

/** Compact counts for labels: 950, 1.2k, 12k. */
export function compactCount(value: number): string {
  const n = Math.max(0, Math.floor(value));
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(Math.floor(n / 100) / 10).toString()}k`;
  return `${Math.floor(n / 1000)}k`;
}

/**
 * Search shortcuts under "More ways to discover". Each term is a subject the
 * catalogue actually covers and that `search-terms.ts` expands with aliases,
 * so none of them lands on an empty results page.
 */
export const POPULAR_SEARCHES: readonly string[] = [
  "amoled",
  "quotes",
  "jdm",
  "space",
  "couple",
  "moon",
  "ocean",
  "bible verse",
];

/** Pick a random item for "Surprise me". `random` is injectable for tests. */
export function pickRandom<T>(items: readonly T[], random: () => number = Math.random): T | undefined {
  if (items.length === 0) return undefined;
  const index = Math.min(items.length - 1, Math.floor(random() * items.length));
  return items[index];
}
