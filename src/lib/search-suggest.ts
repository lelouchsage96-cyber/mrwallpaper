/**
 * Search-as-you-type suggestions, matched in memory against a small index of
 * the catalogue (tag phrases, collection names, wallpaper titles). The index
 * is loaded once and cached, so typing never runs a database query per key.
 *
 * Kept free of `@/` imports so it runs under
 * `node --experimental-strip-types --test` without a bundler.
 */

export type SuggestTerm = { text: string; weight: number };
export type SuggestCategory = { name: string; slug: string };
export type SuggestWallpaper = {
  id: string;
  slug: string;
  title: string;
  categoryName: string;
  thumbnailUrl: string;
  weight: number;
};

export type SuggestIndex = {
  terms: SuggestTerm[];
  categories: SuggestCategory[];
  wallpapers: SuggestWallpaper[];
};

export type Suggestions = {
  terms: string[];
  categories: SuggestCategory[];
  wallpapers: Array<Omit<SuggestWallpaper, "weight">>;
};

export function normalizeSuggestQuery(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s'-]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * How well `text` matches what has been typed so far: 3 when it starts with
 * it, 2 when a later word starts with it, 1 when it merely contains it,
 * 0 for no match. Prefix matches are what make type-ahead feel right.
 */
export function matchScore(text: string, query: string): number {
  if (!query) return 0;
  const haystack = normalizeSuggestQuery(text);
  if (haystack.startsWith(query)) return 3;
  if (haystack.includes(` ${query}`) || haystack.includes(`-${query}`)) return 2;
  if (query.length >= 3 && haystack.includes(query)) return 1;
  return 0;
}

function rank<T>(items: readonly T[], score: (item: T) => number, weight: (item: T) => number, length: (item: T) => number) {
  return items
    .map((item) => ({ item, score: score(item) }))
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        weight(b.item) - weight(a.item) ||
        length(a.item) - length(b.item),
    )
    .map((entry) => entry.item);
}

export function suggest(
  index: SuggestIndex,
  rawQuery: string,
  limits: { terms?: number; categories?: number; wallpapers?: number } = {},
): Suggestions {
  const query = normalizeSuggestQuery(rawQuery);
  if (query.length < 1) return { terms: [], categories: [], wallpapers: [] };

  const categories = rank(
    index.categories,
    (category) => Math.max(matchScore(category.name, query), matchScore(category.slug.replace(/-/g, " "), query)),
    () => 0,
    (category) => category.name.length,
  ).slice(0, limits.categories ?? 3);

  // Terms that just repeat a collection name are already offered above.
  const categoryNames = new Set(categories.map((category) => normalizeSuggestQuery(category.name)));
  const seen = new Set<string>();
  const terms = rank(index.terms, (term) => matchScore(term.text, query), (term) => term.weight, (term) => term.text.length)
    .map((term) => normalizeSuggestQuery(term.text))
    .filter((text) => {
      if (!text || seen.has(text) || categoryNames.has(text)) return false;
      seen.add(text);
      return true;
    })
    .slice(0, limits.terms ?? 6);

  // Titles need at least two characters: one letter matches half the catalogue.
  const wallpapers =
    query.length < 2
      ? []
      : rank(index.wallpapers, (w) => matchScore(w.title, query), (w) => w.weight, (w) => w.title.length)
          .slice(0, limits.wallpapers ?? 4)
          .map(({ weight: _weight, ...rest }) => rest);

  return { terms, categories, wallpapers };
}

/** Splits `text` around the first match of `query`, for bolding the typed part. */
export function highlightParts(text: string, rawQuery: string): Array<{ text: string; match: boolean }> {
  const query = normalizeSuggestQuery(rawQuery);
  if (!query) return [{ text, match: false }];
  const at = text.toLowerCase().indexOf(query);
  if (at < 0) return [{ text, match: false }];
  return [
    { text: text.slice(0, at), match: false },
    { text: text.slice(at, at + query.length), match: true },
    { text: text.slice(at + query.length), match: false },
  ].filter((part) => part.text.length > 0);
}
