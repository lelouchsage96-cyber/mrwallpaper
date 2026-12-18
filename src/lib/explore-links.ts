/**
 * Links into the in-app Explore page, filtered to one category.
 *
 * The slug always comes from the category data itself (`categorySlug` on a
 * wallpaper, `slug` on a category row): the same slug the database and the
 * search API use. Nothing here knows any category by name, so a category
 * added later works without a code change.
 */

export const EXPLORE_PATH = "/app/explore";

type CategoryRef = { slug?: string | null } | { categorySlug?: string | null } | string | null | undefined;

function slugOf(category: CategoryRef): string {
  if (!category) return "";
  if (typeof category === "string") return category.trim();
  if ("categorySlug" in category) return (category.categorySlug ?? "").trim();
  if ("slug" in category) return (category.slug ?? "").trim();
  return "";
}

/**
 * `/app/explore?category=<slug>` for a category, a wallpaper (its
 * `categorySlug`) or a bare slug. Without a usable slug it returns the
 * unfiltered Explore page rather than a broken filter.
 */
export function getExploreCategoryUrl(category: CategoryRef): string {
  const slug = slugOf(category);
  if (!slug || slug === "null" || slug === "undefined") return EXPLORE_PATH;
  return `${EXPLORE_PATH}?${new URLSearchParams({ category: slug }).toString()}`;
}

/** Lowercase words joined by hyphens: "Motivational / Quotes" → "motivational-quotes". */
export function normalizeCategoryKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Finds the category a `?category=` value names, in the full category list.
 * An exact slug wins; otherwise the value is compared, normalized, with each
 * category's slug and name, so a hand-typed `?category=Bible%20Verses` still
 * lands on the right one. Returns undefined when nothing matches.
 */
export function resolveExploreCategory<T extends { slug: string; name: string }>(
  value: string | null | undefined,
  categories: readonly T[],
): T | undefined {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return undefined;
  const exact = categories.find((category) => category.slug === raw);
  if (exact) return exact;
  const key = normalizeCategoryKey(raw);
  if (!key) return undefined;
  return (
    categories.find((category) => normalizeCategoryKey(category.slug) === key) ??
    categories.find((category) => normalizeCategoryKey(category.name) === key)
  );
}
