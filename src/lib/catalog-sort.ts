/**
 * Sort options on the public catalogue and category pages. The default
 * ("trending") is the indexable view; the others are `noindex, follow` and keep
 * the default page as their canonical, so they never compete with it in search.
 */
export type CatalogSort = "trending" | "latest" | "popular";

export const CATALOG_SORTS: Array<{ id: CatalogSort; label: string; hint: string }> = [
  { id: "trending", label: "Trending", hint: "Most downloaded in the last 30 days" },
  { id: "latest", label: "Latest", hint: "Newest uploads first" },
  { id: "popular", label: "Popular", hint: "Most downloaded of all time" },
];

export function parseCatalogSort(value: unknown): CatalogSort | undefined {
  return value === "latest" || value === "popular" ? value : undefined;
}

/** Maps the public sort to the order the card queries understand. */
export function catalogOrder(sort: CatalogSort | undefined): "trending" | "fresh" | "downloads" {
  if (sort === "latest") return "fresh";
  if (sort === "popular") return "downloads";
  return "trending";
}

/** Builds `/path?sort=…&page=…`, leaving out defaults so the indexable URL stays clean. */
export function catalogHref(path: string, opts: { sort?: CatalogSort; page?: number; q?: string }): string {
  const params = new URLSearchParams();
  if (opts.q) params.set("q", opts.q);
  if (opts.sort && opts.sort !== "trending") params.set("sort", opts.sort);
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

const GENERIC_TAG = /\b(wallpapers?|backgrounds?|phone|vertical|iphone|android|profile picture|pfp|4k|hd)\b/;

/** Keeps tag chips that describe a subject, not ones that restate "phone wallpaper". */
export function usefulTags(names: string[], categoryName: string, take = 10): string[] {
  const category = categoryName.toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim().toLowerCase();
    if (!name || name.length > 28 || GENERIC_TAG.test(name) || name === category || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
    if (out.length >= take) break;
  }
  return out;
}
