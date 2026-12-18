/**
 * Sort options on the public catalogue and category pages. The default
 * ("trending") is the indexable view; the others are `noindex, follow` and keep
 * the default page as their canonical, so they never compete with it in search.
 */
export type CatalogSort = "trending" | "week" | "latest" | "popular";

export const CATALOG_SORTS: Array<{ id: CatalogSort; label: string; hint: string }> = [
  { id: "trending", label: "Trending", hint: "Most downloaded in the last 30 days" },
  { id: "week", label: "This week", hint: "Most downloaded in the last 7 days" },
  { id: "latest", label: "Latest", hint: "Newest uploads first" },
  { id: "popular", label: "Popular", hint: "Most downloaded of all time" },
];

export function parseCatalogSort(value: unknown): CatalogSort | undefined {
  return value === "latest" || value === "popular" || value === "week" ? value : undefined;
}

/** Maps the public sort to the order the card queries understand. */
export function catalogOrder(sort: CatalogSort | undefined): "trending" | "week" | "fresh" | "downloads" {
  if (sort === "latest") return "fresh";
  if (sort === "week") return "week";
  if (sort === "popular") return "downloads";
  return "trending";
}

/**
 * Device filter on the public catalogue. "phone" covers iPhone and Android,
 * "tablet" covers iPad and Android tablets; wallpapers made for both appear
 * under either.
 */
export type CatalogDevice = "phone" | "tablet";

export const CATALOG_DEVICES: Array<{ id: CatalogDevice | undefined; label: string; hint: string }> = [
  { id: undefined, label: "All devices", hint: "Phones and tablets" },
  { id: "phone", label: "Phone", hint: "iPhone and Android" },
  { id: "tablet", label: "Tablet", hint: "iPad and Android tablets" },
];

export function parseCatalogDevice(value: unknown): CatalogDevice | undefined {
  return value === "phone" || value === "tablet" ? value : undefined;
}

/** Category slugs are lowercase words joined by hyphens; anything else is ignored. */
export function parseCatalogCategory(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 60
    ? value
    : undefined;
}

/**
 * Sort labels depend on whether there is a search: with one, the default
 * order is relevance ("Best match"); without, it is trending.
 */
export function catalogSortOptions(hasQuery: boolean): Array<{ id: CatalogSort; label: string; hint: string }> {
  return CATALOG_SORTS.map((option) =>
    option.id === "trending" && hasQuery
      ? { ...option, label: "Best match", hint: "Closest matches first" }
      : option.id === "latest"
        ? { ...option, label: "Newest" }
        : option,
  );
}

/**
 * Builds `/path?q=…&category=…&device=…&sort=…&page=…`, leaving out defaults
 * so the indexable URL stays clean.
 */
export function catalogHref(
  path: string,
  opts: { sort?: CatalogSort; page?: number; q?: string; category?: string; device?: CatalogDevice },
): string {
  const params = new URLSearchParams();
  if (opts.q) params.set("q", opts.q);
  if (opts.category) params.set("category", opts.category);
  if (opts.device) params.set("device", opts.device);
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
