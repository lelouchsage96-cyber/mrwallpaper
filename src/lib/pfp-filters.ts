/**
 * Filter state for the PFP pages: an optional category (a path segment), a
 * sort and an optional search. Shared by the index (/pfps) and the category
 * pages (/pfps/:slug) so every switch keeps the other two choices.
 */
export type PfpSort = "trending" | "latest" | "downloads" | "favorites";

export const PFP_SORTS: { id: PfpSort; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "latest", label: "Latest" },
  { id: "downloads", label: "Most Downloaded" },
  { id: "favorites", label: "Most Saved" },
];

export function parsePfpSort(value: unknown): PfpSort | undefined {
  return value === "latest" || value === "downloads" || value === "favorites" ? value : undefined;
}

/**
 * Trimmed search of at most 80 characters, or undefined when empty. Used by
 * every search page. The router parses `?q=911` as a number and `?q=true` as a
 * boolean, so those count as searches too.
 */
export function parsePfpQuery(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return undefined;
  const clean = String(value).trim().replace(/\s+/g, " ").slice(0, 80).trim();
  return clean || undefined;
}

export function parsePage(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n > 1 ? Math.floor(n) : undefined;
}

/** `/pfps` or `/pfps/:slug`, with `q` and `sort` only when they differ from the default. */
export function pfpHref(opts: { category?: string | null; sort?: PfpSort; q?: string; page?: number }): string {
  const base = opts.category ? `/pfps/${opts.category}` : "/pfps";
  const params = new URLSearchParams();
  const q = parsePfpQuery(opts.q);
  if (q) params.set("q", q);
  if (opts.sort && opts.sort !== "trending") params.set("sort", opts.sort);
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
