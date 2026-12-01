import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import type { ExploreMeta, WallpaperCard } from "@/lib/types";
import { fetchCardsByIds, fetchCategories } from "./queries";
import { optionalAuthMiddleware } from "./optional-auth";

const PAGE_SIZE = 24;

// Cache public Explore reads briefly; signed-in results must never be shared.
type GuestCacheEntry = { expiresAt: number; value: Promise<unknown> };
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
  if (hit && hit.expiresAt > now) return hit.value as Promise<T>;
  if (hit) guestCache.delete(key);
  let value: Promise<T>;
  value = load().catch((err) => {
    if (guestCache.get(key)?.value === value) guestCache.delete(key);
    throw err;
  });
  guestCache.set(key, { expiresAt: now + ttlMs, value });
  if (guestCache.size > 128) {
    for (const [oldestKey, entry] of guestCache) {
      if (entry.expiresAt <= now) guestCache.delete(oldestKey);
    }
    while (guestCache.size > 128) {
      const oldestKey = guestCache.keys().next().value;
      if (!oldestKey) break;
      guestCache.delete(oldestKey);
    }
  }
  return value;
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

const STOP_WORDS = new Set([
  "wallpaper",
  "wallpapers",
  "background",
  "backgrounds",
  "download",
  "free",
  "4k",
  "hd",
  "uhd",
  "a",
  "an",
  "the",
  "for",
  "of",
  "to",
  "my",
  "your",
  "with",
  "and",
]);

const SEARCH_ALIASES: Record<string, string[]> = {
  motivation: ["motivational", "inspiration", "inspirational"],
  motivational: ["motivation", "inspiration", "inspirational"],
  inspiration: ["inspirational", "motivation", "motivational"],
  inspirational: ["inspiration", "motivation", "motivational"],
  bible: ["biblical", "scripture", "christian", "verse"],
  biblical: ["bible", "scripture", "christian", "verse"],
  scripture: ["bible", "biblical", "christian", "verse"],
  christian: ["bible", "biblical", "scripture", "verse"],
  amoled: ["oled"],
  oled: ["amoled"],
  car: ["cars", "automotive", "vehicle"],
  cars: ["car", "automotive", "vehicle"],
  automotive: ["car", "cars", "vehicle"],
  vehicle: ["car", "cars", "automotive"],
  city: ["urban"],
  urban: ["city"],
  nature: ["landscape", "scenery"],
  landscape: ["nature", "scenery"],
  scenery: ["nature", "landscape"],
  anime: ["manga"],
  manga: ["anime"],
  islam: ["islamic", "muslim", "quran"],
  islamic: ["islam", "muslim", "quran"],
  muslim: ["islam", "islamic", "quran"],
  quran: ["islam", "islamic", "muslim"],
  football: ["soccer"],
  soccer: ["football"],
  iphone: ["phone", "mobile"],
  android: ["phone", "mobile"],
  mobile: ["phone", "iphone", "android"],
  phone: ["mobile", "iphone", "android"],
  ipad: ["tablet"],
  tablet: ["ipad"],
  minimal: ["minimalist", "clean", "simple"],
  minimalist: ["minimal", "clean", "simple"],
  cute: ["kawaii", "adorable", "sweet"],
  kawaii: ["cute", "adorable"],
  bow: ["ribbon", "bows"],
  ribbon: ["bow", "bows"],
  flower: ["flowers", "floral", "blossom"],
  flowers: ["flower", "floral", "blossom"],
  floral: ["flower", "flowers", "blossom"],
  faith: ["christian", "bible", "scripture", "jesus"],
  jesus: ["christian", "faith", "bible"],
  discipline: ["motivation", "motivational", "focus"],
  study: ["focus", "productivity", "motivation"],
  calm: ["peaceful", "soft", "serene"],
  peaceful: ["calm", "serene", "soft"],
  space: ["cosmic", "galaxy", "stars"],
  galaxy: ["space", "cosmic", "stars"],
  gray: ["grey"],
  grey: ["gray"],
  burgundy: ["maroon", "wine", "red"],
};

type SearchSort = "latest" | "trending" | "downloads" | "favorites";
type SearchDevice = "all" | "phone" | "tablet";

function normalizeQuery(value: string): string {
  return value
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9%+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function searchGroups(value: string): { phrase: string; groups: string[][] } {
  const normalized = normalizeQuery(value);
  if (!normalized) return { phrase: "", groups: [] };

  const rawTokens = normalized.split(" ").filter(Boolean);
  const usefulTokens = rawTokens.filter((token) => !STOP_WORDS.has(token));
  const tokens = (usefulTokens.length > 0 ? usefulTokens : rawTokens).slice(0, 6);
  const phrase = tokens.join(" ");

  const groups = tokens.map((token) => {
    const values = new Set<string>([token, ...(SEARCH_ALIASES[token] ?? [])]);
    if (token.length > 3) {
      if (token.endsWith("s")) values.add(token.slice(0, -1));
      else values.add(`${token}s`);
    }
    return [...values];
  });

  return { phrase, groups };
}

function baseOrder(sort: SearchSort): string {
  if (sort === "latest") return "w.published_at desc nulls last, w.created_at desc";
  if (sort === "downloads") return "w.download_count desc, w.published_at desc nulls last";
  if (sort === "favorites") return "w.favorite_count desc, w.download_count desc";
  return "w.download_count desc, w.favorite_count desc, w.published_at desc nulls last";
}

export const getSearchMetaV2 = createServerFn({ method: "GET" }).handler(async (): Promise<ExploreMeta> => cachedGuestRead("explore:meta", SEARCH_CACHE_TTL_MS, async () => {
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

export const searchWallpapersV2 = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      q: z.string().optional(),
      access: z.enum(["free", "premium"]).optional(),
      sort: z.enum(["latest", "trending", "downloads", "favorites"]).optional(),
      offset: z.number().int().min(0).optional(),
      categorySlug: z.string().optional(),
      device: z.enum(["all", "phone", "tablet"]).optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<{ items: WallpaperCard[]; offset: number; hasMore: boolean; relaxed: boolean }> => {
    // A single character matches most of the catalogue through `like '%x%'`,
    // so it is never a useful search — and it is exactly what a crawler walking
    // ?q= URLs produces. Two characters keeps real queries like "4k" working.
    const query = data.q?.trim();
    if (query && query.length < 2) {
      return { items: [], offset: data.offset ?? 0, hasMore: false, relaxed: false };
    }
    const load = async () => {
    try {
      const sql = await getSql();
      const params: unknown[] = [];
      const where = [
        "w.status = 'approved'",
        "(w.format is null or w.format not in ('mp4', 'mov', 'webm'))",
        "(w.canonical_path is null or w.canonical_path not like '/pfp/%')",
      ];

      if (data.categorySlug) {
        const categories = await fetchCategories();
        const category = categories.find((item) => item.slug === data.categorySlug);
        if (!category) return { items: [], offset: data.offset ?? 0, hasMore: false, relaxed: false };
        params.push(category.id);
        where.push(`w.category_id = $${params.length}`);
      }

      if (data.access === "premium") where.push("w.access_type = 'premium'");
      if (data.access === "free") where.push("w.access_type = 'free'");

      const device: SearchDevice = data.device ?? "phone";
      if (device === "phone") where.push("w.device_type in ('phone', 'both')");
      if (device === "tablet") where.push("w.device_type in ('tablet', 'both')");

      const { phrase, groups } = searchGroups(data.q ?? "");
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

      const rows = await sql.query<{ id: string; relevance: number | string; matched_groups: number | string }>(
        `${tagIndexSql}
         select w.id, ${relevance} as relevance, ${matchedGroupsSql} as matched_groups
         from wallpapers w
         join categories c on c.id = w.category_id
         ${tagJoinSql}
         where ${where.join(" and ")}
         order by ${phrase ? "relevance desc, " : ""}${baseOrder(sort)}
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
      return { items: [], offset: data.offset ?? 0, hasMore: false, relaxed: false };
    }
    };
    return context.userId
      ? load()
      : cachedGuestRead(`explore:search:${JSON.stringify(data)}`, SEARCH_CACHE_TTL_MS, load);
  });
