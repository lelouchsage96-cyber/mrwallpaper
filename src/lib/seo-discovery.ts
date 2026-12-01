/**
 * Indexing and discovery rules shared by routes, the sitemap and tests.
 *
 * Kept free of `@/` imports and server code so it runs under
 * `node --experimental-strip-types --test` without a bundler.
 */

/**
 * A category with fewer approved wallpapers than this is a thin page: a short
 * grid plus a generic intro. It stays reachable for visitors but is marked
 * `noindex, follow` and left out of the sitemap. The rule is computed from live
 * data, so a category becomes indexable again by itself once it grows.
 */
export const MIN_INDEXABLE_CATEGORY_SIZE = 8;

/**
 * Whether a rendered category page is too thin to index. Only page 1 can be
 * judged from its own payload: a page with a next page is never thin, and any
 * page past 1 implies the category already filled page 1.
 */
export function isThinCategoryPage(opts: { page: number; itemCount: number; hasMore: boolean }): boolean {
  if (opts.page > 1 || opts.hasMore) return false;
  return opts.itemCount < MIN_INDEXABLE_CATEGORY_SIZE;
}

/**
 * Device hubs served by `/wallpapers/$slug` from `DEVICE_HUBS` in `seo.ts`.
 * They are real, indexable landing pages but have no database row, so the
 * sitemap has to list them explicitly. `/wallpapers/all` is left out on
 * purpose: it duplicates `/wallpapers`.
 */
export const SITEMAP_DEVICE_HUB_PATHS = [
  "/wallpapers/iphone",
  "/wallpapers/android",
  "/wallpapers/ipad",
  "/wallpapers/tablet",
] as const;

/** Indexable static pages that are not catalogue listings. */
export const SITEMAP_STATIC_PATHS = [
  "/about",
  "/contact",
  "/faq",
  "/legal/privacy",
  "/legal/terms",
  "/legal/copyright",
  "/legal/guidelines",
] as const;

export type CuratedCollection = {
  /** Category slug the collection opens. Must be an existing category. */
  slug: string;
  label: string;
  blurb: string;
};

/**
 * Hand-picked entry points into the catalogue. Each one opens an existing,
 * indexable category page rather than creating a new URL, so no thin or
 * duplicate pages are added and no extra query is needed: covers come from the
 * category list every page already loads.
 *
 * "Love & Couples" points at the Love category, which holds the couple and
 * initials designs; there are too few couple wallpapers (about 21 across the
 * site) for a page of their own.
 */
export const CURATED_COLLECTIONS: readonly CuratedCollection[] = [
  { slug: "motivational", label: "Motivational", blurb: "Quotes and reminders for your lock screen" },
  { slug: "anime", label: "Anime", blurb: "Characters, scenes and stills" },
  { slug: "nature", label: "Nature", blurb: "Mountains, forests, sea and sky" },
  { slug: "cars", label: "Cars", blurb: "Supercars, JDM and classics" },
  { slug: "love", label: "Love & Couples", blurb: "Hearts, roses and couple initials" },
  { slug: "space", label: "Space", blurb: "Planets, stars and galaxies" },
];

/**
 * Pair curated collections with the categories a page already loaded, keeping
 * the curated order and silently dropping any collection whose category is
 * missing or hidden — a renamed category must not render a dead link.
 */
export function resolveCuratedCollections<C extends { slug: string }>(
  categories: readonly C[],
  collections: readonly CuratedCollection[] = CURATED_COLLECTIONS,
): Array<CuratedCollection & { category: C }> {
  const bySlug = new Map(categories.map((category) => [category.slug, category] as const));
  return collections.flatMap((collection) => {
    const category = bySlug.get(collection.slug);
    return category ? [{ ...collection, category }] : [];
  });
}

/**
 * Category strip order for browsing: curated collections first (with their
 * curated label), then every other category in its existing order, capped at
 * `limit`. Nothing is duplicated and nothing is fetched.
 */
export function discoveryCategoryOrder<C extends { slug: string; name: string }>(
  categories: readonly C[],
  limit: number,
  collections: readonly CuratedCollection[] = CURATED_COLLECTIONS,
): Array<{ category: C; label: string }> {
  const curated = resolveCuratedCollections(categories, collections).map((item) => ({
    category: item.category,
    label: item.label,
  }));
  const used = new Set(curated.map((item) => item.category.slug));
  const rest = categories
    .filter((category) => !used.has(category.slug))
    .map((category) => ({ category, label: category.name }));
  return [...curated, ...rest].slice(0, Math.max(0, limit));
}
