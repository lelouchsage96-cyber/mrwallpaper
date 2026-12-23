import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import type { ExploreMeta, WallpaperCard } from "@/lib/types";
import {
  fetchCardsByIds,
  fetchCategories,
  kindOnlySql,
  momentumJoin,
  WALLPAPER_ONLY_SQL,
  type CatalogKind,
} from "./queries";
import { resolveThumb } from "@/lib/media";
import { suggest, type SuggestIndex, type Suggestions } from "@/lib/search-suggest";
import { optionalAuthMiddleware } from "./optional-auth";
import { buildVocabulary, normalizeQuery, searchGroups, suggestCorrection, type Vocabulary } from "@/lib/search-terms";
import { publicServerFnCache } from "./public-cache";
import { fromGuestCatalog } from "./guest-catalog-store";
import { PUBLIC_EDGE_CACHE } from "@/lib/cache-headers";

const PAGE_SIZE = 24;

// Cache public Explore reads briefly; signed-in results must never be shared.
// Holds only finished results: on Workers a load still in flight belongs to the
// request that started it and cannot be awaited by another request.
type GuestCacheEntry = { expiresAt: number; data: unknown };
const cacheGlobal = globalThis as typeof globalThis & {
  __mrwallpaperExploreCache__?: Map<string, GuestCacheEntry>;
};
const guestCache = cacheGlobal.__mrwallpaperExploreCache__ ??=
  new Map<string, GuestCacheEntry>();

/** Guest search results are public and change only when the catalogue does. */
const SEARCH_CACHE_TTL_MS = 3_600_000;

function cachedGuestRead<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = guestCache.get(key);
  if (hit && hit.expiresAt > now) return Promise.resolve(hit.data as T);
  return load().then((data) => {
    const at = Date.now();
    guestCache.set(key, { expiresAt: at + ttlMs, data });
    if (guestCache.size > 128) {
      for (const [oldestKey, entry] of guestCache) {
        if (entry.expiresAt <= at) guestCache.delete(oldestKey);
      }
      while (guestCache.size > 128) {
        const oldestKey = guestCache.keys().next().value;
        if (!oldestKey) break;
        guestCache.delete(oldestKey);
      }
    }
    return data;
  });
}

const POPULAR_SEARCHES = [
  "motivational",
  "bible verse",
  "amoled",
  "anime",
  "cars",
  "nature",
  "minimal",
  "dark",
];

type SearchSort = "latest" | "trending" | "week" | "downloads" | "favorites";
type SearchDevice = "all" | "phone" | "tablet";

function baseOrder(sort: SearchSort): string {
  if (sort === "latest") return "w.published_at desc nulls last, w.created_at desc";
  if (sort === "downloads") return "w.download_count desc, w.published_at desc nulls last";
  if (sort === "favorites") return "w.favorite_count desc, w.download_count desc";
  return "coalesce(rd.recent, 0) desc, w.download_count desc, w.favorite_count desc, w.published_at desc nulls last";
}

export const getSearchMetaV2 = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(PUBLIC_EDGE_CACHE)])
  .handler(async (): Promise<ExploreMeta> => cachedGuestRead("explore:meta", SEARCH_CACHE_TTL_MS, async () => {
  try {
    return {
      categories: await fetchCategories(),
      popular: POPULAR_SEARCHES,
    };
  } catch (error) {
    console.error("[search-v2] meta", error);
    return { categories: [], popular: POPULAR_SEARCHES };
  }
}));

/**
 * Words a catalogue actually uses, weighted by how often: tag names on its
 * approved items, their titles and category names. Wallpapers, PFPs and
 * banners each get their own list, so a misspelled PFP search is corrected to
 * a word that finds PFPs. One query per list, held for an hour; only read
 * when a search comes back empty or partial.
 */
export function loadVocabulary(kind: CatalogKind | "wallpaper" = "wallpaper"): Promise<Vocabulary> {
  const only = kind === "wallpaper" ? WALLPAPER_ONLY_SQL : kindOnlySql(kind);
  return cachedGuestRead(`explore:vocabulary:${kind}`, SEARCH_CACHE_TTL_MS, async () => {
    try {
      const held = await fromGuestCatalog(null, (catalog) => catalog.vocabulary(kind));
      if (held) return buildVocabulary(held.value);
      const sql = await getSql();
      // Split into words in SQL: ~2,800 rows instead of ~11,000 phrases.
      const rows = await sql.query<{ text: string; n: number | string }>(
        `with src as (
           select lower(t.name) as text, count(*)::int as n
           from wallpaper_tags wt
           join tags t on t.id = wt.tag_id
           join wallpapers w on w.id = wt.wallpaper_id and w.status = 'approved' and ${only}
           group by lower(t.name)
           union all
           select lower(w.title), 1 from wallpapers w where w.status = 'approved' and ${only}
           union all
           select lower(c.name), 50
           from categories c
           where exists (
             select 1 from wallpapers w
             where w.category_id = c.id and w.status = 'approved' and ${only}
           )
         )
         select word as text, sum(n)::int as n
         from src, regexp_split_to_table(src.text, '[^a-z0-9]+') as word
         where length(word) >= 3
         group by word`,
      );
      return buildVocabulary(rows.map((r) => ({ text: r.text, n: Number(r.n) })));
    } catch (error) {
      console.error("[search-v2] vocabulary", error);
      return new Map();
    }
  });
}

/**
 * Runs a search, and when it finds nothing (or only matches part of the
 * query) runs it again with misspelled words corrected, keeping whichever is
 * better. Later pages correct the same way, so paging through corrected
 * results keeps working.
 */
export async function withSpellingFallback<T extends { items: unknown[]; relaxed?: boolean }>(
  query: string | undefined,
  kind: CatalogKind | "wallpaper",
  run: (q: string | undefined) => Promise<T>,
): Promise<T & { correctedQuery?: string }> {
  const first = await run(query);
  const clean = query?.trim();
  if (!clean || (first.items.length > 0 && !first.relaxed)) return first;
  const fix = suggestCorrection(clean, await loadVocabulary(kind));
  if (!fix || fix === normalizeQuery(clean)) return first;
  const second = await run(fix);
  const better =
    second.items.length > 0 && (first.items.length === 0 || (Boolean(first.relaxed) && !second.relaxed));
  return better ? { ...second, correctedQuery: fix } : first;
}

export const searchWallpapersV2 = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      q: z.string().optional(),
      access: z.enum(["free", "premium"]).optional(),
      sort: z.enum(["latest", "trending", "week", "downloads", "favorites"]).optional(),
      offset: z.number().int().min(0).optional(),
      categorySlug: z.string().optional(),
      device: z.enum(["all", "phone", "tablet"]).optional(),
      /**
       * Tablet browsing shows one shape at a time so the grid stays tidy:
       * "landscape" is wider than tall; "portrait" is square or taller, with
       * squares listed first so each shape forms its own block.
       */
      shape: z.enum(["landscape", "portrait"]).optional(),
      /**
       * "relevance" (default): best matches first, `sort` breaks ties.
       * "sort": every match qualifies, then `sort` alone orders them, so
       * "Newest" with a search really is newest first.
       */
      order: z.enum(["relevance", "sort"]).optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<{ items: WallpaperCard[]; offset: number; hasMore: boolean; relaxed: boolean; correctedQuery?: string }> => {
    // A single character matches most of the catalogue through `like '%x%'`,
    // so it is never a useful search — and it is exactly what a crawler walking
    // ?q= URLs produces. Two characters keeps real queries like "4k" working.
    const query = data.q?.trim();
    if (query && query.length < 2) {
      return { items: [], offset: data.offset ?? 0, hasMore: false, relaxed: false };
    }
    const runQuery = async (q: string | undefined) => {
    try {
      const sql = await getSql();
      const params: unknown[] = [];
      const where = [
        "w.status = 'approved'",
        "(w.format is null or w.format not in ('mp4', 'mov', 'webm'))",
        WALLPAPER_ONLY_SQL,
      ];

      let categoryId: string | undefined;
      if (data.categorySlug) {
        const categories = await fetchCategories();
        const category = categories.find((item) => item.slug === data.categorySlug);
        if (!category) return { items: [], offset: data.offset ?? 0, hasMore: false, relaxed: false };
        categoryId = category.id;
        params.push(category.id);
        where.push(`w.category_id = $${params.length}`);
      }

      if (data.access === "premium") where.push("w.access_type = 'premium'");
      if (data.access === "free") where.push("w.access_type = 'free'");

      const device: SearchDevice = data.device ?? "phone";
      if (device === "phone") where.push("w.device_type in ('phone', 'both')");
      if (device === "tablet") where.push("w.device_type in ('tablet', 'both')");
      if (data.shape === "landscape") where.push("w.width > w.height");
      if (data.shape === "portrait") where.push("w.width <= w.height");
      const shapeOrder = data.shape === "portrait" ? "(w.width < w.height) asc, " : "";

      const { phrase, groups } = searchGroups(q ?? "");
      let relevance = "0";
      let matchedGroupsSql = "0";
      // Materialize tags once, avoiding repeated tag-ID probes per synonym.
      const tagIndexSql = phrase && groups.length > 0
        ? `with tag_index as materialized (
             select wt.wallpaper_id,
                    array_agg(lower(t.name)) as tag_names
             from wallpaper_tags wt
             join tags t on t.id = wt.tag_id
             group by wt.wallpaper_id
           )`
        : "";
      const tagJoinSql = tagIndexSql
        ? "left join tag_index tx on tx.wallpaper_id = w.id"
        : "";

      if (phrase && groups.length > 0) {
        params.push(phrase);
        const exactAt = params.length;
        params.push(`${phrase}%`);
        const prefixAt = params.length;
        params.push(`%${phrase}%`);
        const containsAt = params.length;

        const groupMatches: string[] = [];
        const groupScores: string[] = [];

        for (const group of groups) {
          const patterns = group.map((term) => `%${term}%`);
          params.push(patterns);
          const at = params.length;
          const match = `(lower(w.title) like any($${at}::text[])
            or lower(c.name) like any($${at}::text[])
            or replace(lower(c.slug), '-', ' ') like any($${at}::text[])
            or lower(coalesce(w.alt_text, '')) like any($${at}::text[])
            or lower(coalesce(w.description, '')) like any($${at}::text[])
            or lower(coalesce(w.primary_keyword, '')) like any($${at}::text[])
            or lower(coalesce(w.device_type, 'phone')) like any($${at}::text[])
            or exists (
              select 1 from unnest(coalesce(tx.tag_names, array[]::text[])) as tn(name)
              where tn.name like any($${at}::text[])
            ))`;
          groupMatches.push(match);
          groupScores.push(`(
            case when lower(w.title) like any($${at}::text[]) then 18 else 0 end +
            case when lower(c.name) like any($${at}::text[]) or replace(lower(c.slug), '-', ' ') like any($${at}::text[]) then 12 else 0 end +
            case when exists (
              select 1 from unnest(coalesce(tx.tag_names, array[]::text[])) as tn(name)
              where tn.name like any($${at}::text[])
            ) then 10 else 0 end +
            case when lower(coalesce(w.primary_keyword, '')) like any($${at}::text[]) then 14 else 0 end +
            case when lower(coalesce(w.alt_text, '')) like any($${at}::text[]) then 6 else 0 end +
            case when lower(coalesce(w.description, '')) like any($${at}::text[]) then 4 else 0 end +
            case when lower(coalesce(w.device_type, 'phone')) like any($${at}::text[]) then 3 else 0 end
          )`);
        }

        const minimumMatches = groups.length <= 2 ? groups.length : Math.max(2, groups.length - 1);
        const matchedGroups = groupMatches
          .map((match) => `(case when ${match} then 1 else 0 end)`)
          .join(" + ");
        where.push(`(${matchedGroups}) >= ${minimumMatches}`);
        relevance = `(
          case when lower(w.title) = $${exactAt} then 150 else 0 end +
          case when lower(w.title) like $${prefixAt} then 100 else 0 end +
          case when lower(c.name) = $${exactAt} or replace(lower(c.slug), '-', ' ') = $${exactAt} then 90 else 0 end +
          case when $${exactAt} = any(coalesce(tx.tag_names, array[]::text[])) then 85 else 0 end +
          case when lower(coalesce(w.primary_keyword, '')) = $${exactAt} then 95 else 0 end +
          case when lower(w.title) like $${containsAt} then 60 else 0 end +
          case when lower(coalesce(w.primary_keyword, '')) like $${containsAt} then 55 else 0 end +
          ${groupScores.join(" + ")}
        )`;
        matchedGroupsSql = matchedGroups;
      }

      const offset = data.offset ?? 0;
      const sort = data.sort ?? "trending";
      params.push(PAGE_SIZE + 1);
      const limitAt = params.length;
      params.push(offset);
      const offsetAt = params.length;

      const held = await fromGuestCatalog(context.userId, (catalog) =>
        catalog.searchWallpapers({
          q, categoryId, access: data.access, device, shape: data.shape, order: data.order,
          sort, limit: PAGE_SIZE + 1, offset,
        }),
      );
      const rows = held?.value ?? await sql.query<{ id: string; relevance: number | string; matched_groups: number | string }>(
        `${tagIndexSql}
         select w.id, ${relevance} as relevance, ${matchedGroupsSql} as matched_groups
         from wallpapers w
         join categories c on c.id = w.category_id
         ${tagJoinSql}
         ${momentumJoin(sort)}
         where ${where.join(" and ")}
         order by ${shapeOrder}${phrase && data.order !== "sort" ? "relevance desc, " : ""}${baseOrder(sort)}
         limit $${limitAt} offset $${offsetAt}`,
        params,
      );

      const hasMore = rows.length > PAGE_SIZE;
      const pageRows = rows.slice(0, PAGE_SIZE);
      const ids = pageRows.map((row) => row.id);
      const items = await fetchCardsByIds(ids, context.userId);
      const relaxed = Boolean(
        phrase &&
        pageRows.length > 0 &&
        !pageRows.some((row) => Number(row.matched_groups) >= groups.length),
      );
      return { items, offset: offset + items.length, hasMore: relaxed ? false : hasMore, relaxed };
    } catch (error) {
      console.error("[search-v2]", error);
      return { items: [] as WallpaperCard[], offset: data.offset ?? 0, hasMore: false, relaxed: false };
    }
    };
    // Zero or partial results: retry with typo-corrected words.
    const load = () => withSpellingFallback(data.q, "wallpaper", runQuery);
    return context.userId
      ? load()
      : cachedGuestRead(`explore:search:${JSON.stringify(data)}`, SEARCH_CACHE_TTL_MS, load);
  });

/**
 * Everything search-as-you-type matches against: tag phrases used on two or
 * more wallpapers, collection names, and wallpaper titles. About a thousand
 * rows, loaded once an hour per instance; every keystroke after that is
 * answered from memory.
 */
function loadSuggestIndex(): Promise<SuggestIndex> {
  return cachedGuestRead("explore:suggest-index", SEARCH_CACHE_TTL_MS, async () => {
    try {
      const sql = await getSql();
      const still = "(w.format is null or w.format not in ('mp4', 'mov', 'webm'))";
      const held = await fromGuestCatalog(null, (catalog) => catalog.suggestRows());
      const [tags, titles, categories] = await Promise.all([
        held?.value.tags ?? sql.query<{ name: string; n: number | string }>(
          `select lower(t.name) as name, count(*)::int as n
           from wallpaper_tags wt
           join tags t on t.id = wt.tag_id
           join wallpapers w on w.id = wt.wallpaper_id
           where w.status = 'approved' and ${still} and ${WALLPAPER_ONLY_SQL}
             and length(t.name) between 2 and 40
           group by lower(t.name)
           having count(*) >= 2`,
        ),
        held?.value.titles ?? sql.query<{
          id: string;
          slug: string | null;
          title: string;
          category_name: string;
          thumbnail_url: string | null;
          download_count: number | string;
        }>(
          `select w.id, w.slug, w.title, c.name as category_name, w.download_count,
                  (select a.path from wallpaper_assets a
                    where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url
           from wallpapers w
           join categories c on c.id = w.category_id
           where w.status = 'approved' and ${still} and ${WALLPAPER_ONLY_SQL}`,
        ),
        fetchCategories(),
      ]);
      return {
        terms: tags.map((row) => ({ text: row.name, weight: Number(row.n) || 0 })),
        categories: categories.map((category) => ({ name: category.name, slug: category.slug })),
        wallpapers: titles.map((row) => ({
          id: row.id,
          slug: row.slug || row.id,
          title: row.title,
          categoryName: row.category_name,
          thumbnailUrl: resolveThumb(row.id, row.thumbnail_url, row.slug),
          weight: Number(row.download_count) || 0,
        })),
      };
    } catch (error) {
      console.error("[search-v2] suggest index", error);
      return { terms: [], categories: [], wallpapers: [] };
    }
  });
}

/**
 * Type-ahead suggestions: search terms, collections and wallpapers by name.
 * The response is the same for every visitor, so the CDN holds it per query.
 * When nothing matches, a spelling correction is offered instead.
 */
export const getSearchSuggestions = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(PUBLIC_EDGE_CACHE)])
  .validator(z.object({ q: z.string().max(80) }))
  .handler(async ({ data }): Promise<Suggestions & { correction?: string }> => {
    const query = normalizeQuery(data.q);
    const result = suggest(await loadSuggestIndex(), query);
    if (query.length >= 4 && !result.terms.length && !result.categories.length && !result.wallpapers.length) {
      const fix = suggestCorrection(query, await loadVocabulary("wallpaper"));
      if (fix && fix !== query) return { ...result, correction: fix };
    }
    return result;
  });
