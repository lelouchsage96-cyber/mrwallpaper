import { earlyPages, ITEM_ID, packPage, type EarlyPage } from "@/lib/pro/catalog";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { catalogOrder, usefulTags } from "@/lib/catalog-sort";
import { parsePfpQuery } from "@/lib/pfp-filters";
import { authMiddleware } from "@/lib/auth/middleware";
import { isPublicCatalogDocumentRequest, optionalAuthMiddleware } from "./optional-auth";
import { publicServerFnCache } from "./public-cache";
import { PUBLIC_EDGE_CACHE, SETTINGS_EDGE_CACHE } from "@/lib/cache-headers";
import { mergeMediation } from "@/lib/ads";
import { holidayLook, isChristmasItem, ringNeighbors } from "@/lib/holiday";
import { downloadExt, resolveOriginal, resolveThumb } from "@/lib/media";
import { FREE_A_DAY } from "@/lib/pro/catalog";
import { buildRelatedSections, relatedCategoriesFrom } from "@/lib/related-sections";
import {
  fetchCardList,
  fetchCardsByIds,
  fetchCategories,
  fetchDetail,
  fetchCategoryStats,
  fetchFeaturedIds,
  fetchPfpCardsByIds,
  fetchPfpCategories,
  fetchPfpDetail,
  fetchPfpSitemapEntries,
  fetchSeoRedirect,
  fetchSimilarCards,
  fetchCollectionNeighbors,
  fetchSimilarPfpCards,
  fetchMatchingKindCards,
  fetchMatchingKindCardsFilled,
  fetchNameRows,
  fetchSitemapEntries,
  lookupPfpRef,
  lookupWallpaperRef,
  marketplaceEnabled,
  searchPfpCards,
} from "./queries";
import { withSpellingFallback } from "./search-v2";
import { fromGuestCatalog } from "./guest-catalog-store";
import { BROWSE_KINDS, type NamedItem } from "@/lib/browse-names";
import { DEVICE_HUBS, PAGE_SIZE, bannerPath, categoryPath, pfpPath, wallpaperPath } from "@/lib/seo";
import type {
  AdContext,
  AppConfig,
  AppNotification,
  Category,
  DownloadHistoryItem,
  DownloadRequestResult,
  ExploreMeta,
  FeatureFlags,
  HolidayCards,
  HomePayload,
  MatchingSet,
  PhoneShelves,
  WallpaperCard,
  WallpaperDetail,
} from "@/lib/types";

function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

async function settle<T>(label: string, task: Promise<T>, fallback: T): Promise<T> {
  try {
    return await task;
  } catch (err) {
    console.error(`[home] ${label}`, err);
    return fallback;
  }
}

function dailyRecommendationOrder(cards: WallpaperCard[], seed: string): WallpaperCard[] {
  function hash(value: string): number {
    let result = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      result ^= value.charCodeAt(index);
      result = Math.imul(result, 16777619);
    }
    return result >>> 0;
  }

  return [...cards].sort((a, b) => {
    const aHash = hash(`${seed}:${a.id}`);
    const bHash = hash(`${seed}:${b.id}`);
    return aHash === bHash ? a.id.localeCompare(b.id) : aHash - bHash;
  });
}

function recommendationDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

// Wallpaper of the Day changes once a day, at midnight Nepal time, and never
// because a new wallpaper was posted: it is picked from wallpapers published
// before today began, so posting today cannot change today's pick.
const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60_000;

function nepalDayNumber(now = Date.now()): number {
  return Math.floor((now + NEPAL_OFFSET_MS) / 86_400_000);
}

function nepalDayStartIso(now = Date.now()): string {
  return new Date(nepalDayNumber(now) * 86_400_000 - NEPAL_OFFSET_MS).toISOString();
}

function dailyWallpaperOfDay(cards: WallpaperCard[], now = Date.now()): WallpaperCard | null {
  const pool = [...cards.slice(0, 12)].sort((a, b) => a.id.localeCompare(b.id));
  if (pool.length === 0) return null;
  return pool[nepalDayNumber(now) % pool.length] ?? null;
}

// Workers note: a promise made while serving one request cannot be awaited by
// another request once the first has ended ("This promise was created by a
// request that has since ended"). So this cache holds only finished values,
// never a load still in flight; two cold requests may each load once.
type PublicReadCacheEntry = {
  expiresAt: number;
  data: unknown;
};

const cacheGlobal = globalThis as typeof globalThis & {
  __mrwallpaperPublicReadCache__?: Map<string, PublicReadCacheEntry>;
};

const publicReadCache =
  cacheGlobal.__mrwallpaperPublicReadCache__ ??=
    new Map<string, PublicReadCacheEntry>();

function cachedPublicRead<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = publicReadCache.get(key);
  // A public document request is the CDN (re)filling its copy, which it then
  // keeps for a day. Read fresh rather than from this instance's memory, so a
  // refresh after publishing cannot pick up an hour-old copy and pin it at the
  // edge. The fresh result still refills the memory cache.
  const fresh = isPublicCatalogDocumentRequest();
  if (!fresh && hit && hit.expiresAt > now) return Promise.resolve(hit.data as T);

  return load().then((data) => {
    const at = Date.now();
    publicReadCache.set(key, { expiresAt: at + ttlMs, data });
    if (publicReadCache.size > 200) {
      for (const [cacheKey, entry] of publicReadCache) {
        if (entry.expiresAt <= at) publicReadCache.delete(cacheKey);
      }
      while (publicReadCache.size > 200) {
        const oldest = publicReadCache.keys().next().value as string | undefined;
        if (!oldest) break;
        publicReadCache.delete(oldest);
      }
    }
    return data;
  });
}

/**
 * Public catalog reads only change when the catalog changes, which happens when
 * an admin publishes — not on a visitor's request. Hold them for an hour in the
 * instance (the edge holds the rendered pages longer), so a crawler
 * sweeping thousands of URLs cannot keep waking Postgres.
 *
 * Failures are never stored: `cachedPublicRead` drops a rejected entry, so an
 * outage cannot be cached for an hour.
 */
const PUBLIC_READ_TTL_MS = 3_600_000;

/** Admin settings and feature flags: long enough to stop per-request reads,
 * short enough that a change in /ops shows up without a redeploy. */
const SETTINGS_TTL_MS = 300_000;

async function readFlags(): Promise<FeatureFlags> {
  return cachedPublicRead("feature-flags", SETTINGS_TTL_MS, loadFlags);
}

async function loadFlags(): Promise<FeatureFlags> {
  const raw = (await readSettings(["feature_flags"]))[0]?.value;
  const stored = parseJson<FeatureFlags>(raw, {
    creator_marketplace_enabled: false,
    premium_enabled: false,
    notifications_enabled: true,
    recommendations_enabled: true,
    lifetime_purchase_enabled: false,
  });
  return {
    ...stored,
    creator_marketplace_enabled: false,
    premium_enabled: false,
    lifetime_purchase_enabled: false,
  };
}

/** Public settings, from the guest copy when it may answer. */
async function readSettings(keys: string[]): Promise<Array<{ key: string; value: unknown }>> {
  const held = await fromGuestCatalog(null, (catalog) => catalog.settings(keys));
  if (held) return held.value;
  const sql = await getSql();
  return sql.query<{ key: string; value: unknown }>(
    `select key, value from app_settings where key = any($1::text[])`,
    [keys],
  );
}

/**
 * Day key -> user, so the seeding pass runs at most once per user per day on a
 * warm instance. Both inserts below are deduped by `notifications_user_dedupe_idx`
 * anyway; it is the reads around them that were repeating on every home load.
 */
const notificationSeedDay = new Map<string, string>();

async function ensureNotifications(userId: string) {
  const today = recommendationDayKey();
  if (notificationSeedDay.get(userId) === today) return;
  if (notificationSeedDay.size > 500) notificationSeedDay.clear();
  notificationSeedDay.set(userId, today);
  try {
    await seedNotifications(userId);
  } catch (error) {
    // Not done after all: the next home load tries again.
    notificationSeedDay.delete(userId);
    throw error;
  }
}

async function seedNotifications(userId: string) {
  const sql = await getSql();
  const flags = await readFlags();
  if (!flags.notifications_enabled) return;

  const wotd = await fetchFeaturedIds("wotd");
  if (wotd[0]) {
    await sql.query(
      `insert into notifications
         (id, user_id, kind, title, body, wallpaper_id, href, dedupe_key)
       values ($1, $2, 'wotd', 'Wallpaper of the Day', 'A new lock screen is up.', $3, $4, $5)
       on conflict do nothing`,
      [
        crypto.randomUUID(),
        userId,
        wotd[0],
        `/wallpaper/${wotd[0]}`,
        `wotd:${wotd[0]}`,
      ],
    );
  }
}

/**
 * Christmas and New Year wallpapers for the home, found by title and tags.
 * Both lists travel together so the page can switch looks by itself. The ones
 * already among the newest go last, since "Fresh" shows them right below.
 * Undefined once the holidays are over, which also stops the two reads.
 */
async function fetchHolidayCards(newest: WallpaperCard[]): Promise<HolidayCards | undefined> {
  if (!holidayLook()) return undefined;
  const none: WallpaperCard[] = [];
  const [christmas, newYear] = await cachedPublicRead("holiday-cards", PUBLIC_READ_TTL_MS, () =>
    Promise.all([
      settle("holiday:christmas", fetchCardList(null, { order: "fresh", limit: 24, device: "phone", search: "christmas" }), none),
      settle("holiday:new-year", fetchCardList(null, { order: "fresh", limit: 12, device: "phone", search: "new year" }), none),
    ]),
  );
  const isNewest = new Set(newest.map((card) => card.id));
  const olderFirst = (cards: WallpaperCard[]) =>
    [...cards.filter((card) => !isNewest.has(card.id)), ...cards.filter((card) => isNewest.has(card.id))].slice(0, 12);
  return { christmas: olderFirst(christmas), newYear: olderFirst(newYear) };
}

/**
 * Previous and next among the Christmas wallpapers, for a Christmas wallpaper's
 * page. The page uses them only while the Christmas look is on, and its own
 * collection the rest of the time. No read at all for other wallpapers.
 */
async function fetchChristmasNeighbors(detail: WallpaperDetail) {
  if (holidayLook() !== "christmas" || !isChristmasItem(detail)) return null;
  const ring = await cachedPublicRead("holiday-ring", PUBLIC_READ_TTL_MS, () =>
    fetchCardList(null, { order: "fresh", limit: 100, device: "phone", search: "christmas" }),
  );
  return ringNeighbors(ring, detail.id);
}

export const getHomeFeed = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ tasteIds: z.array(z.string()).optional() }).optional())
  .handler(async ({ context, data }): Promise<HomePayload> => {
    const run = async (): Promise<HomePayload> => {
    const userId = context.userId;
    let tasteIds = data?.tasteIds ?? [];
    const none: WallpaperCard[] = [];
    const marketOn = await marketplaceEnabled();
    const creators: HomePayload["creators"] = [];
    const [categories, trendingRaw, freshRaw, tabletRaw, editorIds, loved, categoryStats, wotdPool] =
      await Promise.all([
        // Categories and trending carry the page. If they fail, the database is
        // in trouble and this must throw: a hollow but "successful" payload
        // would be stored for an hour here and at the CDN, and crawlers would
        // index an empty site. The optional strips below still degrade quietly.
        fetchCategories(),
        fetchCardList(userId, { order: "trending", limit: 24, device: "phone" }),
        settle("fresh", fetchCardList(userId, { order: "fresh", limit: 18, device: "phone" }), none),
        settle("tablet", fetchCardList(userId, { order: "fresh", limit: 6, device: "tablet" }), none),
        settle("editors", fetchFeaturedIds("editors_choice"), []),
        settle("loved", fetchCardList(userId, { order: "favorites", limit: 12, device: "phone" }), none),
        settle("categoryStats", fetchCategoryStats(), []),
        settle(
          "wotdPool",
          fetchCardList(userId, { order: "fresh", limit: 12, device: "phone", publishedBefore: nepalDayStartIso() }),
          none,
        ),
      ]);
    if (userId) {
      try {
        const sql = await getSql();
        const saved = await sql.query<{ category_id: string }>(
          `select category_id from user_tastes where user_id = $1`,
          [userId],
        );
        if (saved.length) tasteIds = saved.map((r) => r.category_id);
      } catch (err) {
        console.error("[home] taste", err);
      }
    }
    const [editors, recommended, holiday] = await Promise.all([
      settle("editorCards", fetchCardsByIds(editorIds, userId), none),
      tasteIds.length >= 3
        ? settle(
            "recommended",
            fetchCardList(userId, { order: "trending", limit: 24, device: "phone", categoryIds: tasteIds }),
            none,
          )
        : Promise.resolve(none),
      settle("holiday", fetchHolidayCards(freshRaw), undefined),
    ]);

    const recommendationSeed = [
      recommendationDayKey(),
      userId ?? "guest",
      ...[...tasteIds].sort(),
    ].join(":");
    const dailyRecommended = dailyRecommendationOrder(recommended, recommendationSeed);
    const wotdCard = dailyWallpaperOfDay(
      wotdPool.length > 0 ? wotdPool : freshRaw.length > 0 ? freshRaw : trendingRaw,
    );
    const wotdId = wotdCard?.id ?? null;
    const trending = trendingRaw.filter((w) => w.id !== wotdId).slice(0, 16);
    const fresh = freshRaw.filter((w) => w.id !== wotdId).slice(0, 8);

    let notificationsOn = true;
    let unreadCount = 0;
    let hasTaste = tasteIds.length >= 3;
    if (userId) {
      try {
        const sql = await getSql();
        await ensureNotifications(userId);
        // One round-trip for the three account counters this strip needs.
        const [account] = await sql.query<{
          notifications_on: boolean | number | null;
          unread: number;
          tastes: number;
        }>(
          `select
             (select p.notifications_on from profiles p where p.user_id = $1) as notifications_on,
             (select count(*)::int from notifications n
               where n.user_id = $1 and n.read_at is null) as unread,
             (select count(*)::int from user_tastes t where t.user_id = $1) as tastes`,
          [userId],
        );
        if (account?.notifications_on !== null && account?.notifications_on !== undefined) {
          notificationsOn = account.notifications_on === true || account.notifications_on === 1;
        }
        unreadCount = Number(account?.unread) || 0;
        hasTaste = (Number(account?.tastes) || 0) >= 3;
      } catch (err) {
        console.error("[home] account", err);
      }
    }

    // Recently viewed is kept in the browser (src/lib/recently-viewed.ts), so
    // reading a wallpaper's detail page no longer writes a row to Postgres.
    const recent: WallpaperCard[] = [];

    return {
      wotd: wotdCard,
      trending,
      fresh,
      recommended: dailyRecommended,
      editors,
      loved,
      premium: [],
      live: [],
      recent,
      tablet: tabletRaw,
      categories,
      categoryStats,
      creators: marketOn ? creators : [],
      unreadCount,
      hasTaste,
      notificationsOn,
      marketplaceOn: marketOn,
      holiday,
    };
    };
    return context.userId ? run() : cachedPublicRead(`home:${JSON.stringify(data ?? {})}`, PUBLIC_READ_TTL_MS, run);

  });

/**
 * Sideways shelves for the phone home: a few PFP and banner rows, and
 * "matching sets" (a trending wallpaper with a profile picture and a banner
 * that share its tags). Public, so it is cached like the other catalogue reads.
 * Every part degrades to empty on its own, and the home hides an empty shelf.
 */
export const getPhoneShelves = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(PUBLIC_EDGE_CACHE)])
  .handler(async (): Promise<PhoneShelves> => cachedPublicRead("phone-shelves", PUBLIC_READ_TTL_MS, async () => {
    const none: WallpaperCard[] = [];
    const [pfpCategories, bannerCategories] = await Promise.all([
      settle("shelves:pfp-cats", fetchPfpCategories("pfp"), [] as Category[]),
      settle("shelves:banner-cats", fetchPfpCategories("banner"), [] as Category[]),
    ]);
    const shelf = (categories: Category[], slug: string, kind: "pfp" | "banner") => {
      const categoryId = categories.find((c) => c.slug === slug)?.id;
      if (!categoryId) return Promise.resolve(none);
      return settle(
        `shelves:${kind}:${slug}`,
        searchPfpCards(null, { order: "trending", limit: 10, categoryId, kind }).then((r) => r.items),
        none,
      );
    };
    const [animePfps, aestheticPfps, darkBanners, sets] = await Promise.all([
      shelf(pfpCategories, "anime", "pfp"),
      shelf(pfpCategories, "aesthetic", "pfp"),
      shelf(bannerCategories, "dark", "banner"),
      settle("shelves:sets", fetchMatchingSets(4), [] as MatchingSet[]),
    ]);
    return { animePfps, aestheticPfps, darkBanners, sets };
  }));

async function fetchMatchingSets(limit: number): Promise<MatchingSet[]> {
  const candidates = await fetchCardList(null, { order: "trending", limit: 12, device: "phone" });
  if (candidates.length === 0) return [];
  const held = await fromGuestCatalog(null, (catalog) => catalog.tagNames(candidates.map((c) => c.id)));
  const sql = await getSql();
  const tagRows = held?.value ?? await sql.query<{ wallpaper_id: string; names: string[] }>(
    `select wt.wallpaper_id, array_agg(t.name) as names
     from wallpaper_tags wt join tags t on t.id = wt.tag_id
     where wt.wallpaper_id = any($1::text[])
     group by wt.wallpaper_id`,
    [candidates.map((c) => c.id)],
  );
  const tagsById = new Map(tagRows.map((row) => [String(row.wallpaper_id), row.names ?? []] as const));
  const found = await Promise.all(
    candidates.map(async (card) => {
      // Only the fields the matcher reads: id, tags and category.
      const source = { ...card, tags: tagsById.get(card.id) ?? [] } as unknown as WallpaperDetail;
      const [pfps, banners] = await Promise.all([
        fetchMatchingKindCards(source, "pfp", 3).catch(() => none()),
        fetchMatchingKindCards(source, "banner", 3).catch(() => none()),
      ]);
      return { card, pfps, banners };
    }),
  );
  const usedPfps = new Set<string>();
  const usedBanners = new Set<string>();
  const sets: MatchingSet[] = [];
  for (const { card, pfps, banners } of found) {
    if (sets.length >= limit) break;
    const pfp = pfps.find((p) => !usedPfps.has(p.id));
    const banner = banners.find((b) => !usedBanners.has(b.id));
    if (!pfp || !banner) continue;
    usedPfps.add(pfp.id);
    usedBanners.add(banner.id);
    sets.push({ wallpaper: card, pfp, banner });
  }
  return sets;
}

function none(): WallpaperCard[] {
  return [];
}

export const getAppConfig = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(SETTINGS_EDGE_CACHE)])
  .handler(
  async (): Promise<AppConfig> =>
    cachedPublicRead("app-config", SETTINGS_TTL_MS, async () => {
      // Premium is disabled, so this payload is fully public. Read all config in
      // one round-trip instead of waking Postgres for each individual setting.
      const keys = [
        "feature_flags",
        "maintenance_mode",
        "ads_enabled",
        "daily_download_limit",
        "adsense_client",
        "adsense_banner_slot",
        "adsense_feed_slot",
        "adsense_anchor_slot",
      ];
      const rows = await readSettings(keys);
      const values = new Map(rows.map((row) => [row.key, row.value]));
      const flags = {
        ...parseJson<FeatureFlags>(values.get("feature_flags"), {
          creator_marketplace_enabled: false,
          premium_enabled: false,
          notifications_enabled: true,
          recommendations_enabled: true,
          lifetime_purchase_enabled: false,
        }),
        creator_marketplace_enabled: false,
        premium_enabled: false,
        lifetime_purchase_enabled: false,
      };
      const read = <T,>(key: string, fallback: T): T =>
        parseJson<T>(values.get(key), fallback);
      return {
        maintenanceMode: read<boolean>("maintenance_mode", false),
        adsEnabled: read<boolean>("ads_enabled", false),
        dailyDownloadLimit: read<number>("daily_download_limit", 40),
        featureFlags: flags,
        adsenseClient: read<string>("adsense_client", ""),
        adsenseBannerSlot: read<string>("adsense_banner_slot", ""),
        adsenseFeedSlot: read<string>("adsense_feed_slot", ""),
        adsenseAnchorSlot: read<string>("adsense_anchor_slot", ""),
      };
    }),
);

export const getExploreMeta = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(PUBLIC_EDGE_CACHE)])
  .handler(async (): Promise<ExploreMeta> => cachedPublicRead("explore-meta", PUBLIC_READ_TTL_MS, async () => {
  const categories = await fetchCategories();
  const held = await fromGuestCatalog(null, (catalog) => catalog.data.firstTags.map((name) => ({ name })));
  const popularRows = held ? held.value : await settle(
    "explore.tags",
    getSql().then((sql) =>
      sql.query<{ name: string }>(
        // Alphabetical, not popular. Ordering by use would need a count over
        // wallpaper_tags; left as-is until that index lands.
        `select name from tags order by name asc limit 8`,
      ),
    ),
    [],
  );
  return { categories, popular: popularRows.map((r) => r.name) };
}));

export const searchWallpapers = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      q: z.string().optional(),
      access: z.enum(["free", "premium"]).optional(),
      sort: z.enum(["latest", "trending", "week", "downloads", "favorites"]).optional(),
      offset: z.number().int().min(0).optional(),
      categorySlug: z.string().optional(),
      device: z.enum(["all", "phone", "tablet"]).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const run = async () => {
    const cats = await fetchCategories();
    const categoryId = data.categorySlug ? cats.find((c) => c.slug === data.categorySlug)?.id : undefined;
    const order =
      data.sort === "latest"
        ? "fresh"
        : data.sort === "downloads"
          ? "downloads"
          : data.sort === "favorites"
            ? "favorites"
            : data.sort === "week"
              ? "week"
              : "trending";
    const items = await fetchCardList(context.userId, {
      order,
      limit: 24,
      offset: data.offset ?? 0,
      categoryId,
      access: data.access,
      search: data.q,
      device: data.device ?? "phone",
    });
    return { items, offset: (data.offset ?? 0) + items.length, hasMore: items.length === 24 };
    };
    return context.userId ? run() : cachedPublicRead(`search:${JSON.stringify(data)}`, PUBLIC_READ_TTL_MS, run);

  });

/** Most-used tags in a category (3+ uses), for the subject chips on its page. */
async function fetchCategoryTopTags(categoryId: string): Promise<string[]> {
  const held = await fromGuestCatalog(null, (catalog) => catalog.topTags(categoryId));
  if (held) return held.value;
  try {
    const sql = await getSql();
    const rows = await sql.query<{ name: string }>(
      `select lower(t.name) as name
       from wallpaper_tags wt
       join tags t on t.id = wt.tag_id
       join wallpapers w on w.id = wt.wallpaper_id
       where w.category_id = $1 and w.status = 'approved'
       group by lower(t.name)
       having count(*) >= 3
       order by count(*) desc, lower(t.name) asc
       limit 40`,
      [categoryId],
    );
    return rows.map((r) => r.name);
  } catch (error) {
    console.error("[category] top tags", error);
    return [];
  }
}

/**
 * The visible category list is never legitimately empty. fetchCategories()
 * swallows database errors and returns [], and the category routes turn "slug
 * not in the list" into a 404 — which Vercel's CDN caches and Google treats as
 * "page removed". Search Console showed exactly that on /wallpapers/motivational,
 * /love and /bible-verse. Throwing here makes a hiccup a 500 instead: not cached
 * (here or at the CDN) and retried by Google.
 */
function requireCategories<T>(categories: T[]): T[] {
  if (categories.length === 0) throw new Error("Categories are temporarily unavailable");
  return categories;
}

export const getCategoryPage = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      slug: z.string(),
      sort: z.enum(["trending", "week", "latest", "popular"]).optional(),
      page: z.number().int().min(1).optional(),
      offset: z.number().int().min(0).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const run = async () => {
    const page = data.page ?? (data.offset ? Math.floor(data.offset / PAGE_SIZE) + 1 : 1);
    const offset = (page - 1) * PAGE_SIZE;
    const slug = data.slug === "bible-verses" ? "bible-verse" : data.slug;
    const cats = requireCategories(await fetchCategories());
    const category = cats.find((c) => c.slug === slug) ?? null;
    const hub = DEVICE_HUBS[slug];
    if (!category && !hub && slug !== "all") {
      return {
        category: null,
        hub: null,
        categories: cats,
        sort: data.sort ?? "trending",
        topTags: [] as string[],
        items: [] as WallpaperCard[],
        hasMore: false,
        page,
        pages: 0,
      };
    }
    const device = hub?.device === "tablet" ? "tablet" : hub?.device === "all" ? "all" : "phone";
    // One read instead of two: the extra row answers "is there another page".
    const sort = data.sort ?? "trending";
    const [rows, tagRows] = await Promise.all([
      fetchCardList(context.userId, {
        order: catalogOrder(sort),
        limit: PAGE_SIZE + 1,
        offset,
        categoryId: category?.id,
        device,
      }),
      // Subject chips for the first page of a real category; same hour-long cache.
      category && page === 1 ? fetchCategoryTopTags(category.id) : Promise.resolve([] as string[]),
    ]);
    const hasMore = rows.length > PAGE_SIZE;
    const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
    return {
      category,
      categories: cats,
      sort,
      topTags: category ? usefulTags(tagRows, category.name) : [],
      hub: hub
        ? { slug, name: hub.name, intro: hub.intro, title: hub.title, description: hub.description }
        : null,
      items,
      page,
      hasMore,
      pages: hasMore ? page + 1 : page,
    };
    };
    return context.userId ? run() : cachedPublicRead(`category:${JSON.stringify(data)}`, PUBLIC_READ_TTL_MS, run);

  });

/** From the packs' own file, which each instance holds in memory. Never from the database. */
async function earlyPageOf(path: string): Promise<EarlyPage | null> {
  const { visitorCatalog } = await import("./pro.server");
  return earlyPages(await visitorCatalog()).find((page) => page.path === path) ?? null;
}

export const getWallpaper = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ context, data }) => {
    // No try/catch: "missing" must mean the row is absent, not that the read
    // failed. A caught failure here used to render a 404 the CDN would cache.
    const run = async () => {
    const ref = await lookupWallpaperRef(data.id);
    if (!ref) return { wallpaper: null, related: [] as WallpaperCard[], status: "missing" as const };
    if (ref.status === "removed" || ref.status === "rejected") {
      return { wallpaper: null, related: [] as WallpaperCard[], status: "gone" as const };
    }
    const canonical = ref.slug || ref.id;
    const detail = await fetchDetail(ref.id, context.userId);
    if (!detail) return { wallpaper: null, related: [] as WallpaperCard[], status: "missing" as const };
    // Similar = tag and category overlap. It also tells us which other
    // categories are related, for the third strip and the category chips.
    const similar = await fetchSimilarCards(context.userId, detail, 16);
    const relatedCategories = relatedCategoriesFrom(similar, detail.categoryId, 3);
    const device = detail.deviceType === "tablet" ? "tablet" : "phone";
    const none: WallpaperCard[] = [];
    const noNeighbors = { previous: null, next: null };
    const [categoryPool, relatedPool, neighbors, matchingPfps, matchingBanners, christmasNeighbors] = await Promise.all([
      settle(
        "detail:category",
        fetchCardList(context.userId, { order: "trending", limit: 24, categoryId: detail.categoryId, device }),
        none,
      ),
      relatedCategories.length > 0
        ? settle(
            "detail:related",
            fetchCardList(context.userId, {
              order: "trending",
              limit: 24,
              categoryIds: relatedCategories.map((category) => category.id),
              device,
            }),
            none,
          )
        : Promise.resolve(none),
      settle("detail:neighbors", fetchCollectionNeighbors(context.userId, detail), noNeighbors),
      settle("detail:look-pfp", fetchMatchingKindCardsFilled(detail, "pfp", 4), none),
      settle("detail:look-banner", fetchMatchingKindCardsFilled(detail, "banner", 2), none),
      settle("detail:christmas", fetchChristmasNeighbors(detail), null),
    ]);
    const sections = buildRelatedSections({
      currentId: detail.id,
      similar,
      sameCategory: categoryPool,
      relatedCategories: relatedPool,
      limits: { similar: 12, sameCategory: 8, related: 8 },
    });
    return {
      wallpaper: detail,
      // `related` keeps its old meaning (similar wallpapers) for the viewer queue.
      related: sections.similar,
      moreInCategory: sections.sameCategory,
      relatedWallpapers: sections.related,
      relatedCategories: relatedCategories.map(({ name, slug }) => ({ name, slug })),
      // Previous/next in the same collection, newest first.
      neighbors,
      christmasNeighbors,
      // "Complete the look": matching profile pictures and TikTok banners.
      look: { pfps: matchingPfps, banners: matchingBanners },
      status: "ok" as const,
      canonicalSlug: canonical,
    };
    };
    // A design of a pack is no row of the gallery. It is found in memory, without waking the database.
    if (ITEM_ID.test(data.id)) {
      const { checkedCatalog } = await import("./pro.server");
      const design = await checkedCatalog((catalog) => packPage(catalog, data.id, Date.now()));
      if (design) return { wallpaper: null, related: [] as WallpaperCard[], status: "early" as const, early: design };
    }
    const key = `wallpaper:${data.id}`;
    const [found, early] = await Promise.all([
      context.userId ? run() : cachedPublicRead(key, PUBLIC_READ_TTL_MS, run),
      earlyPageOf(`/wallpaper/${data.id}`),
    ]);
    if (found.wallpaper || !early) return found;
    // Members have this one first. It opens soon, so "not found" isn't remembered.
    publicReadCache.delete(key);
    const related = await settle(
      "detail:early",
      fetchCardList(context.userId, { order: "trending", limit: 12, categoryId: early.category?.id, device: early.device === "tablet" ? "tablet" : "phone" }),
      [] as WallpaperCard[],
    );
    return { wallpaper: null, related, status: "early" as const, early };
  });

type PfpSort = "trending" | "latest" | "downloads" | "favorites";

function pfpOrder(sort?: PfpSort): "trending" | "fresh" | "downloads" | "favorites" {
  if (sort === "latest") return "fresh";
  if (sort === "downloads") return "downloads";
  if (sort === "favorites") return "favorites";
  return "trending";
}

/** One page of PFPs or banners (optionally searched), with `hasMore`. */
async function pagedPfpSearch(
  userId: string | null,
  opts: Omit<Parameters<typeof searchPfpCards>[1], "limit">,
): Promise<{ items: WallpaperCard[]; hasMore: boolean; relaxed: boolean }> {
  const found = await searchPfpCards(userId, { ...opts, limit: PAGE_SIZE + 1 });
  const hasMore = found.items.length > PAGE_SIZE;
  return { items: hasMore ? found.items.slice(0, PAGE_SIZE) : found.items, hasMore, relaxed: found.relaxed };
}

export const getPfpIndex = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      q: z.string().max(200).optional(),
      sort: z.enum(["trending", "latest", "downloads", "favorites"]).optional(),
      page: z.number().int().min(1).optional(),
    }).optional(),
  )
  .handler(async ({ context, data }) => {
    const page = data?.page ?? 1;
    const sort: PfpSort = data?.sort ?? "trending";
    const q = parsePfpQuery(data?.q);
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      const [categories, found] = await Promise.all([
        fetchPfpCategories(),
        withSpellingFallback(q, "pfp", (term) =>
          pagedPfpSearch(context.userId, { order: pfpOrder(sort), offset, search: term }),
        ),
      ]);
      return { categories, ...found, page, q, sort };
    };
    return context.userId
      ? run()
      : cachedPublicRead(
          `pfps:index:${JSON.stringify({ q: q?.toLowerCase(), sort, page })}`,
          PUBLIC_READ_TTL_MS,
          run,
        );
  });

export const getPfpCategoryPage = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      slug: z.string(),
      q: z.string().max(200).optional(),
      sort: z.enum(["trending", "latest", "downloads", "favorites"]).optional(),
      page: z.number().int().min(1).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const page = data.page ?? 1;
    const sort: PfpSort = data.sort ?? "trending";
    // Search inside one category, so picking a category keeps the search.
    const q = parsePfpQuery(data.q);
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      const categories = requireCategories(await fetchPfpCategories());
      const category = categories.find((item) => item.slug === data.slug) ?? null;
      if (!category) {
        return { category: null, categories, items: [] as WallpaperCard[], page, q, sort, hasMore: false, correctedQuery: undefined };
      }
      const found = await withSpellingFallback(q, "pfp", (term) =>
        pagedPfpSearch(context.userId, { order: pfpOrder(sort), offset, categoryId: category.id, search: term }),
      );
      return { category, categories, ...found, page, q, sort };
    };
    return context.userId
      ? run()
      : cachedPublicRead(
          `pfps:category:${data.slug}:${page}:${sort}${q ? `:${q.toLowerCase()}` : ""}`,
          PUBLIC_READ_TTL_MS,
          run,
        );
  });

export const getPfp = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ context, data }) => {
    const run = async () => {
      const ref = await lookupPfpRef(data.id);
      if (!ref) return { pfp: null, related: [] as WallpaperCard[], status: "missing" as const };
      if (ref.status === "removed" || ref.status === "rejected") {
        return { pfp: null, related: [] as WallpaperCard[], status: "gone" as const };
      }
      const pfp = await fetchPfpDetail(ref.id, context.userId);
      if (!pfp) return { pfp: null, related: [] as WallpaperCard[], status: "missing" as const };
      const related = await fetchSimilarPfpCards(context.userId, pfp, 8);
      return {
        pfp,
        related,
        status: "ok" as const,
        canonicalSlug: ref.slug || ref.id,
      };
    };
    return context.userId
      ? run()
      : cachedPublicRead(`pfp:${data.id}`, PUBLIC_READ_TTL_MS, run);
  });

/*
 * TikTok banners: same table and queries as PFPs, told apart by the /banner/
 * canonical path (kind "banner"). Public reads share the hour-long cache.
 */
export const getBannerIndex = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      q: z.string().max(200).optional(),
      sort: z.enum(["trending", "week", "latest", "popular"]).optional(),
      page: z.number().int().min(1).optional(),
    }).optional(),
  )
  .handler(async ({ context, data }) => {
    const page = data?.page ?? 1;
    const sort = data?.sort ?? "trending";
    const q = parsePfpQuery(data?.q);
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      const [categories, found, total] = await Promise.all([
        fetchPfpCategories("banner"),
        // Matches title, theme name and tags, like PFP search.
        withSpellingFallback(q, "banner", (term) =>
          pagedPfpSearch(context.userId, { order: catalogOrder(sort), offset, kind: "banner", search: term }),
        ),
        // Search results are noindex, so the catalogue size is only needed
        // for the plain index.
        q ? Promise.resolve(0) : countKind("banner"),
      ]);
      return { categories, ...found, page, sort, total, q };
    };
    return context.userId
      ? run()
      : cachedPublicRead(`banners:index:${JSON.stringify({ q: q?.toLowerCase(), sort, page })}`, PUBLIC_READ_TTL_MS, run);
  });

export const getBannerCategoryPage = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      slug: z.string(),
      q: z.string().max(200).optional(),
      sort: z.enum(["trending", "week", "latest", "popular"]).optional(),
      page: z.number().int().min(1).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const page = data.page ?? 1;
    const sort = data.sort ?? "trending";
    // Search inside one theme, so picking a theme keeps the search.
    const q = parsePfpQuery(data.q);
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      // Banner categories are only those that have banners; an empty list is a
      // real answer here, so unlike wallpapers it is not treated as an outage.
      const categories = await fetchPfpCategories("banner");
      const category = categories.find((item) => item.slug === data.slug) ?? null;
      if (!category) {
        return { category: null, categories, items: [] as WallpaperCard[], page, q, sort, hasMore: false, total: 0, correctedQuery: undefined };
      }
      const [found, total] = await Promise.all([
        withSpellingFallback(q, "banner", (term) =>
          pagedPfpSearch(context.userId, {
            order: catalogOrder(sort),
            offset,
            categoryId: category.id,
            kind: "banner",
            search: term,
          }),
        ),
        countKind("banner", category.id),
      ]);
      return { category, categories, ...found, page, q, sort, total };
    };
    return context.userId
      ? run()
      : cachedPublicRead(
          `banners:category:${data.slug}:${page}:${sort}${q ? `:${q.toLowerCase()}` : ""}`,
          PUBLIC_READ_TTL_MS,
          run,
        );
  });

export const getBanner = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ context, data }) => {
    const run = async () => {
      const ref = await lookupPfpRef(data.id, "banner");
      if (!ref) return { banner: null, related: [] as WallpaperCard[], pfps: [] as WallpaperCard[], status: "missing" as const };
      if (ref.status === "removed" || ref.status === "rejected") {
        return { banner: null, related: [] as WallpaperCard[], pfps: [] as WallpaperCard[], status: "gone" as const };
      }
      const banner = await fetchPfpDetail(ref.id, context.userId, "banner");
      if (!banner) {
        return { banner: null, related: [] as WallpaperCard[], pfps: [] as WallpaperCard[], status: "missing" as const };
      }
      // Related = banners sharing its tags, then its category, so each banner
      // gets its own list; matching PFPs the same way. Both top up with
      // popular items so the page always links onward.
      const none: WallpaperCard[] = [];
      const [related, pfps] = await Promise.all([
        settle("banner:related", fetchMatchingKindCardsFilled(banner, "banner", 6), none),
        settle("banner:pfps", fetchMatchingKindCardsFilled(banner, "pfp", 4), none),
      ]);
      return { banner, related, pfps, status: "ok" as const, canonicalSlug: ref.slug || ref.id };
    };
    return context.userId ? run() : cachedPublicRead(`banner:${data.id}`, PUBLIC_READ_TTL_MS, run);
  });

export const getBannerSitemapData = createServerFn({ method: "GET" }).handler(async () =>
  cachedPublicRead("banner-sitemap", PUBLIC_READ_TTL_MS, () => fetchPfpSitemapEntries("banner")),
);

/** Approved banners (optionally in one category), for the "not enough yet" gate. */
async function countKind(kind: "banner", categoryId?: string): Promise<number> {
  const held = await fromGuestCatalog(null, (catalog) => catalog.count(kind, categoryId));
  if (held) return held.value;
  const sql = await getSql();
  const rows = await sql.query<{ n: number }>(
    `select count(*)::int as n from wallpapers w
     where w.status = 'approved' and w.canonical_path like '/banner/%'
       and ($1::text is null or w.category_id = $1)`,
    [categoryId ?? null],
  );
  return Number(rows[0]?.n) || 0;
}

export const getPfpSitemapData = createServerFn({ method: "GET" }).handler(async () =>
  cachedPublicRead("pfp-sitemap", PUBLIC_READ_TTL_MS, fetchPfpSitemapEntries),
);

export const getSitemapData = createServerFn({ method: "GET" }).handler(async () => cachedPublicRead("sitemap", PUBLIC_READ_TTL_MS, fetchSitemapEntries));

const ITEM_PATH = { wallpaper: wallpaperPath, pfp: pfpPath, banner: bannerPath } as const;

/** The lists on /browse: one per wallpaper category, then PFPs and banners, with their sizes. */
export const getBrowseIndex = createServerFn({ method: "GET" }).handler(async () =>
  cachedPublicRead("browse-index", PUBLIC_READ_TTL_MS, async () => {
    const rows = await fetchNameRows();
    const categories = new Map<string, { slug: string; name: string; order: number; count: number }>();
    const kinds = { pfp: 0, banner: 0 };
    for (const row of rows) {
      if (row.kind !== "wallpaper") {
        kinds[row.kind] += 1;
        continue;
      }
      const entry = categories.get(row.category_slug);
      if (entry) entry.count += 1;
      else categories.set(row.category_slug, { slug: row.category_slug, name: row.category_name, order: row.category_order, count: 1 });
    }
    return {
      total: rows.length,
      lists: [
        ...[...categories.values()]
          .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
          .map(({ slug, name, count }) => ({ slug, name: `${name} wallpapers`, count })),
        { slug: "pfps", name: BROWSE_KINDS.pfps.name, count: kinds.pfp },
        { slug: "banners", name: BROWSE_KINDS.banners.name, count: kinds.banner },
      ].filter((list) => list.count > 0),
    };
  }),
);

/** Every name in one of those lists, or null when there is no such list. */
export const getBrowseList = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().max(120) }))
  .handler(async ({ data }) => {
    const rows = await fetchNameRows();
    const kind = data.slug === "pfps" ? "pfp" : data.slug === "banners" ? "banner" : "wallpaper";
    const own = rows.filter((row) => row.kind === kind && (kind !== "wallpaper" || row.category_slug === data.slug));
    if (own.length === 0) return null;
    const items: NamedItem[] = own.map((row) => ({ title: row.title, path: ITEM_PATH[kind](row.slug || row.id) }));
    return {
      name: kind === "wallpaper" ? `${own[0]!.category_name} wallpapers` : BROWSE_KINDS[data.slug as keyof typeof BROWSE_KINDS].name,
      galleryPath: kind === "wallpaper" ? categoryPath(data.slug) : BROWSE_KINDS[data.slug as keyof typeof BROWSE_KINDS].path,
      items,
    };
  });

export const getSeoRedirect = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(PUBLIC_EDGE_CACHE)])
  .validator(z.object({ path: z.string() }))
  .handler(async ({ data }) => {
    // The page of a pack's design never moves, so nobody has to look that up.
    const design = data.path.replace(/^\/wallpaper\//, "");
    if (ITEM_ID.test(design)) {
      const { visitorCatalog } = await import("./pro.server");
      if (packPage(await visitorCatalog(), design, Date.now())) return null;
    }
    return cachedPublicRead(`seo-redirect:${data.path}`, PUBLIC_READ_TTL_MS, () => fetchSeoRedirect(data.path));
  });

export const requestDownload = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      wallpaperId: z.string(),
      source: z.string().optional(),
      guestId: z.string().max(64).optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<DownloadRequestResult> => {
    const userId = context.userId;
    const { proFile } = await import("./pro.server");
    const first = await proFile(data.wallpaperId, userId);
    if (first) return first;
    // Wallpapers, PFPs and banners share the download flow; each lookup only
    // matches its own kind, so try all three.
    const detail =
      (await fetchDetail(data.wallpaperId, userId)) ??
      (await fetchPfpDetail(data.wallpaperId, userId)) ??
      (await fetchPfpDetail(data.wallpaperId, userId, "banner"));
    if (!detail) return { status: "error", message: "Not found" };

    const sql = await getSql();
    const guestId = !userId ? data.guestId?.trim() : undefined;
    const guestUserId =
      guestId && /^[a-zA-Z0-9_-]{8,64}$/.test(guestId) ? `guest:${guestId}` : null;

    // Once Pro is open a free account has a day's worth, and Pro has no limit.
    // Until then only guests are limited.
    const { visitorCatalog } = await import("./pro.server");
    const daily = (await visitorCatalog())?.open ? FREE_A_DAY : null;
    if (!userId) {
      if (!guestUserId) return { status: "needs_auth", daily };
      const recent = await sql.query<{ n: number }>(
        `select count(*)::int as n from downloads
         where user_id = $1 and downloaded_at > now() - interval '1 day'`,
        [guestUserId],
      );
      if ((recent[0]?.n ?? 0) >= 3) return { status: "needs_auth", daily };
    }

    // `full_since` comes along on the file lookup, so the limit costs no extra
    // trip: among the last day's other wallpapers, the time of the one that
    // used up the day. Saving the same wallpaper again never counts twice.
    const assets = await sql.query<{
      path: string;
      mime: string;
      storage: string | null;
      storage_key: string | null;
      full_since: string | Date | null;
    }>(
      `select a.path, a.mime, m.storage, m.storage_key,
              ${
                userId && daily
                  ? `(select max(d.downloaded_at) from downloads d
                      where d.user_id = $2 and d.downloaded_at > now() - interval '1 day' and d.wallpaper_id <> $1
                      group by d.wallpaper_id order by 1 desc offset ${daily - 1} limit 1)`
                  : "null"
              } as full_since
       from wallpaper_assets a
       left join media_files m
         on a.path like '/api/media/%'
        and m.id = substring(a.path from 12)
       where a.wallpaper_id = $1 and a.kind = 'original'
       limit 1`,
      userId && daily ? [data.wallpaperId, userId] : [data.wallpaperId],
    );
    const fullSince = assets[0]?.full_since;
    if (userId && daily && fullSince) {
      // Only now is it worth asking who this is.
      const { isAdmin, viewerAccess } = await import("./pro.server");
      if (!(await viewerAccess(userId)).pro && !(await isAdmin(userId))) {
        return { status: "daily_limit", daily, again: new Date(fullSince).getTime() + 24 * 60 * 60_000 };
      }
    }
    const url = resolveOriginal(data.wallpaperId, assets[0]?.path);
    // Prefer the object on the CDN. The browser falls back to `url` when it
    // cannot read the CDN response (R2 CORS not yet allowing this origin).
    let cdnUrl: string | null = null;
    if (assets[0]?.storage === "r2" && assets[0].storage_key) {
      try {
        const { r2Config, r2PublicUrlFor } = await import("./r2");
        cdnUrl = r2PublicUrlFor(assets[0].storage_key, await r2Config());
      } catch (err) {
        console.error("[download] cdn url", err);
      }
    }
    const ext = downloadExt(detail.format);
    const downloadName =
      detail.title
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\w]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase() || `mrwallpaper-${data.wallpaperId.slice(0, 8)}`;

    if (userId) {
      await sql.query(
        `insert into downloads (id, user_id, wallpaper_id, download_type, source, is_premium_user, authorization_id)
         values ($1, $2, $3, 'free', $4, false, null)`,
        [crypto.randomUUID(), userId, data.wallpaperId, data.source ?? "details"],
      );
    } else if (guestUserId) {
      await sql.query(
        `insert into downloads (id, user_id, wallpaper_id, download_type, source, is_premium_user, authorization_id)
         values ($1, $2, $3, 'free', $4, false, null)`,
        [crypto.randomUUID(), guestUserId, data.wallpaperId, data.source ?? "details"],
      );
    }

    await sql.query(`update wallpapers set download_count = download_count + 1 where id = $1`, [data.wallpaperId]);
    return {
      status: "ok",
      url: `${url}${url.includes("?") ? "&" : "?"}dl=1`,
      cdnUrl,
      filename: `${downloadName}.${ext}`,
      mime: assets[0]?.mime || "image/jpeg",
      isLive: detail.isLive,
      stillUrl: null,
      stillFilename: null,
    };
  });

export const recordAdEvent = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      placement: z.string(),
      format: z.string().optional(),
      creativeId: z.string().optional(),
      network: z.string().optional(),
      clicked: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    try {
      const sql = await getSql();
      await sql.query(
        `insert into ad_impressions (id, placement, format, creative_id, network, clicked)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          crypto.randomUUID(),
          data.placement,
          data.format ?? "display",
          data.creativeId ?? "",
          data.network ?? "house",
          Boolean(data.clicked),
        ],
      );
    } catch {
      /* ads table optional */
    }
    return { ok: true as const };
  });

export const getAdContext = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(SETTINGS_EDGE_CACHE)])
  .handler(async (): Promise<AdContext> => {
    // Was eight sequential single-row reads. The payload has no per-user part,
    // so read the whole set in one go.
    const values = await cachedPublicRead("ad-context", SETTINGS_TTL_MS, async () => {
      const rows = await readSettings([
        "ads_enabled",
        "ad_mediation",
        "adsense_client",
        "adsense_banner_slot",
        "adsense_feed_slot",
        "adsense_anchor_slot",
        "ads_display_ecpm",
      ]);
      return Object.fromEntries(rows.map((row) => [row.key, row.value] as const));
    });
    const read = <T,>(key: string, fallback: T): T => parseJson<T>(values[key], fallback);
    const adsEnabled = read<boolean>("ads_enabled", false);
    return {
      showAds: adsEnabled,
      adsEnabled,
      adsenseClient: read<string>("adsense_client", ""),
      adsenseBannerSlot: read<string>("adsense_banner_slot", ""),
      adsenseFeedSlot: read<string>("adsense_feed_slot", ""),
      adsenseAnchorSlot: read<string>("adsense_anchor_slot", ""),
      displayEcpm: read<number>("ads_display_ecpm", 4.5),
      networks: mergeMediation(read("ad_mediation", [])),
    };
  });

export const listDownloads = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: DownloadHistoryItem[] }> => {
    const sql = await getSql();
    const rows = await sql.query<{ wallpaper_id: string; downloaded_at: string; download_type: string }>(
      `select wallpaper_id, downloaded_at::text as downloaded_at, download_type
       from downloads where user_id = $1 order by downloaded_at desc limit 40`,
      [context.userId],
    );
    const ids = rows.map((row) => row.wallpaper_id);
    const [wallpapers, pfps, banners] = await Promise.all([
      fetchCardsByIds(ids, context.userId),
      fetchPfpCardsByIds(ids, context.userId),
      fetchPfpCardsByIds(ids, context.userId, "banner"),
    ]);
    const byId = new Map<string, { card: WallpaperCard; contentType: DownloadHistoryItem["contentType"] }>([
      ...banners.map((card) => [card.id, { card, contentType: "banner" as const }] as const),
      ...wallpapers.map((card) => [card.id, { card, contentType: "wallpaper" as const }] as const),
      ...pfps.map((card) => [card.id, { card, contentType: "pfp" as const }] as const),
    ]);
    return {
      items: rows
        .map((r) => {
          const hit = byId.get(r.wallpaper_id);
          if (!hit) return null;
          return {
            ...hit.card,
            contentType: hit.contentType,
            downloadedAt: r.downloaded_at,
            downloadType: r.download_type,
          };
        })
        .filter((x): x is DownloadHistoryItem => Boolean(x)),
    };
  });

export const submitReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      wallpaperId: z.string(),
      reason: z.enum(["copyright", "offensive", "spam", "duplicate", "misleading", "other"]),
      notes: z.string().max(400).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await sql.query(
      `insert into reports (id, user_id, wallpaper_id, reason, notes, status)
       values ($1, $2, $3, $4, $5, 'open')`,
      [crypto.randomUUID(), context.userId, data.wallpaperId, data.reason, data.notes ?? ""],
    );
    return { ok: true as const };
  });

export const ensureProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await sql.query(
      `insert into profiles (user_id) values ($1) on conflict (user_id) do nothing`,
      [context.userId],
    );
    return { ok: true as const };
  });

export const getTaste = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const rows = await sql.query<{ category_id: string }>(
      `select category_id from user_tastes where user_id = $1`,
      [context.userId],
    );
    return { categoryIds: rows.map((r) => r.category_id) };
  });

export const saveTaste = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ categoryIds: z.array(z.string()).min(3) }))
  .handler(async ({ context, data }) => {
    if (!context.userId) return { ok: true as const };
    const sql = await getSql();
    await sql.query(`delete from user_tastes where user_id = $1`, [context.userId]);
    for (const id of data.categoryIds) {
      await sql.query(`insert into user_tastes (user_id, category_id) values ($1, $2) on conflict do nothing`, [
        context.userId,
        id,
      ]);
    }
    return { ok: true as const };
  });

export const listNotifications = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: AppNotification[]; notificationsOn: boolean }> => {
    const sql = await getSql();
    await ensureNotifications(context.userId);
    const pref = await sql.query<{ notifications_on: boolean | number }>(
      `select notifications_on from profiles where user_id = $1`,
      [context.userId],
    );
    const on = pref[0] ? pref[0].notifications_on === true || pref[0].notifications_on === 1 : true;
    const rows = await sql.query<{
      id: string;
      kind: string;
      title: string;
      body: string;
      href: string | null;
      wallpaper_id: string | null;
      read_at: string | null;
      created_at: string;
    }>(
      `select id, kind, title, body, href, wallpaper_id, read_at::text as read_at, created_at::text as created_at
       from notifications where user_id = $1 order by created_at desc limit 40`,
      [context.userId],
    );
    const thumbs = await fetchCardsByIds(
      rows.map((r) => r.wallpaper_id).filter((x): x is string => Boolean(x)),
      context.userId,
    );
    const byId = new Map(thumbs.map((c) => [c.id, c]));
    return {
      notificationsOn: on,
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        title: r.title,
        body: r.body,
        href: r.href,
        wallpaperId: r.wallpaper_id,
        thumbnailUrl: r.wallpaper_id ? (byId.get(r.wallpaper_id)?.thumbnailUrl ?? resolveThumb(r.wallpaper_id)) : null,
        read: Boolean(r.read_at),
        createdAt: r.created_at,
      })),
    };
  });

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.string().optional() }).optional())
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    if (data?.id) {
      await sql.query(`update notifications set read_at = now() where id = $1 and user_id = $2`, [
        data.id,
        context.userId,
      ]);
    } else {
      await sql.query(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [
        context.userId,
      ]);
    }
    return { ok: true as const };
  });

export const updateNotificationPref = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ on: z.boolean() }))
  .handler(async ({ context, data }) => {
    await (await getSql()).query(
      `insert into profiles (user_id, notifications_on) values ($1, $2)
       on conflict (user_id) do update set notifications_on = $2, updated_at = now()`,
      [context.userId, data.on],
    );
    return { ok: true as const, on: data.on };
  });

