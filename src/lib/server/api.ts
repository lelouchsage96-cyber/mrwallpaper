import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { catalogOrder, usefulTags } from "@/lib/catalog-sort";
import { authMiddleware } from "@/lib/auth/middleware";
import { optionalAuthMiddleware } from "./optional-auth";
import { mergeMediation } from "@/lib/ads";
import { downloadExt, resolveOriginal, resolveThumb } from "@/lib/media";
import {
  fetchCardList,
  fetchCardsByIds,
  fetchCategories,
  fetchCollections,
  fetchDetail,
  fetchFeaturedIds,
  fetchHomeDuos,
  fetchPairBySlug,
  fetchPairForWallpaper,
  fetchPfpCardList,
  fetchPfpCardsByIds,
  fetchPfpCategories,
  fetchPfpDetail,
  fetchPfpSitemapEntries,
  fetchSeoRedirect,
  fetchSimilarCards,
  fetchSimilarPfpCards,
  fetchSitemapEntries,
  lookupPfpRef,
  lookupWallpaperRef,
  marketplaceEnabled,
  readSeoSettings,
} from "./queries";
import { cleanupAccountData } from "@/lib/auth/account-cleanup.server";
import { DEVICE_HUBS, PAGE_SIZE } from "@/lib/seo";
import type {
  AdContext,
  AppConfig,
  AppNotification,
  Category,
  Collection,
  DownloadHistoryItem,
  DownloadRequestResult,
  ExploreMeta,
  FeatureFlags,
  FavoriteItem,
  HomePayload,
  PremiumPlan,
  WallpaperCard,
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

function dailyWallpaperOfDay(cards: WallpaperCard[]): WallpaperCard | null {
  const pool = [...cards.slice(0, 12)].sort((a, b) => a.id.localeCompare(b.id));
  if (pool.length === 0) return null;
  const dayNumber = Math.floor(Date.now() / 86_400_000);
  return pool[dayNumber % pool.length] ?? null;
}

type PublicReadCacheEntry = {
  expiresAt: number;
  value: Promise<unknown>;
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
  if (hit && hit.expiresAt > now) return hit.value as Promise<T>;
  if (hit) publicReadCache.delete(key);

  let value: Promise<T>;
  value = load().catch((err) => {
    if (publicReadCache.get(key)?.value === value) publicReadCache.delete(key);
    throw err;
  });
  publicReadCache.set(key, { expiresAt: now + ttlMs, value });

  if (publicReadCache.size > 200) {
    for (const [cacheKey, entry] of publicReadCache) {
      if (entry.expiresAt <= now) publicReadCache.delete(cacheKey);
    }
    while (publicReadCache.size > 200) {
      const oldest = publicReadCache.keys().next().value as string | undefined;
      if (!oldest) break;
      publicReadCache.delete(oldest);
    }
  }
  return value;
}

/**
 * Public catalog reads only change when the catalog changes, which happens when
 * an admin publishes — not on a visitor's request. Hold them for an hour in the
 * instance, matching the `s-maxage` on the routes that render them, so a crawler
 * sweeping thousands of URLs cannot keep waking Postgres.
 *
 * Failures are never stored: `cachedPublicRead` drops a rejected entry, so an
 * outage cannot be cached for an hour.
 */
const PUBLIC_READ_TTL_MS = 3_600_000;

/** Admin settings and feature flags: long enough to stop per-request reads,
 * short enough that a change in /ops shows up without a redeploy. */
const SETTINGS_TTL_MS = 300_000;

const PREMIUM_PLANS: PremiumPlan[] = [];

async function isPremiumUser(userId: string | null): Promise<boolean> {
  void userId;
  return false;
}

async function readFlags(): Promise<FeatureFlags> {
  return cachedPublicRead("feature-flags", SETTINGS_TTL_MS, loadFlags);
}

async function loadFlags(): Promise<FeatureFlags> {
  const sql = await getSql();
  const raw = (
    await sql.query<{ value: unknown }>(`select value from app_settings where key = 'feature_flags' limit 1`)
  )[0]?.value;
  const stored = parseJson<FeatureFlags>(raw, {
    creator_marketplace_enabled: false,
    premium_enabled: false,
    rewarded_downloads_enabled: false,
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

async function setting<T>(key: string, fallback: T): Promise<T> {
  const raw = await cachedPublicRead(`setting:${key}`, SETTINGS_TTL_MS, async () => {
    const sql = await getSql();
    const rows = await sql.query<{ value: unknown }>(
      `select value from app_settings where key = $1 limit 1`,
      [key],
    );
    return rows[0]?.value ?? null;
  });
  return parseJson<T>(raw, fallback);
}

/**
 * Day key -> user, so the seeding pass runs at most once per user per day on a
 * warm instance. Both inserts below are deduped by `notifications_user_dedupe_idx`
 * anyway; it is the reads around them that were repeating on every home load.
 */
const notificationSeedDay = new Map<string, string>();

async function ensureNotifications(
  userId: string,
  // The home feed has already computed the duos; take them rather than running
  // the pairing pass a second time. Callers without them (the notifications
  // page) fall back to computing them, which the day key keeps to once a day.
  pairs?: Awaited<ReturnType<typeof fetchHomeDuos>>,
) {
  const today = recommendationDayKey();
  if (notificationSeedDay.get(userId) === today) return;
  if (notificationSeedDay.size > 500) notificationSeedDay.clear();
  notificationSeedDay.set(userId, today);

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

  const pair = (pairs ?? (await fetchHomeDuos(userId)))[0];
  if (pair) {
    await sql.query(
      `insert into notifications
         (id, user_id, kind, title, body, wallpaper_id, href, dedupe_key)
       values ($1, $2, 'pair', $3, 'A Lock & Home pair, composed to live together.', $4, $5, $6)
       on conflict do nothing`,
      [
        crypto.randomUUID(),
        userId,
        pair.name,
        pair.lock.id,
        `/pair/${pair.slug}`,
        `pair:${pair.id}`,
      ],
    );
  }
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
    const [categories, collections, trendingRaw, freshRaw, tabletRaw, editorIds] =
      await Promise.all([
        // Categories and trending carry the page. If they fail, the database is
        // in trouble and this must throw: a hollow but "successful" payload
        // would be stored for an hour here and at the CDN, and crawlers would
        // index an empty site. The optional strips below still degrade quietly.
        fetchCategories(),
        settle("collections", fetchCollections(), []),
        fetchCardList(userId, { order: "trending", limit: 24, device: "phone" }),
        settle("fresh", fetchCardList(userId, { order: "fresh", limit: 12, device: "phone" }), none),
        settle("tablet", fetchCardList(userId, { order: "fresh", limit: 6, device: "tablet" }), none),
        settle("editors", fetchFeaturedIds("editors_choice"), []),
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
    const [editors, pairs, recommended] = await Promise.all([
      settle("editorCards", fetchCardsByIds(editorIds, userId), none),
      settle(
        "duos",
        fetchHomeDuos(
          userId,
          tasteIds,
          !userId && tasteIds.length === 0 ? trendingRaw : undefined,
        ),
        [],
      ),
      tasteIds.length >= 3
        ? settle(
            "recommended",
            fetchCardList(userId, { order: "trending", limit: 24, device: "phone", categoryIds: tasteIds }),
            none,
          )
        : Promise.resolve(none),
    ]);

    const recommendationSeed = [
      recommendationDayKey(),
      userId ?? "guest",
      ...[...tasteIds].sort(),
    ].join(":");
    const dailyRecommended = dailyRecommendationOrder(recommended, recommendationSeed);
    const wotdCard = dailyWallpaperOfDay(freshRaw.length > 0 ? freshRaw : trendingRaw);
    const wotdId = wotdCard?.id ?? null;
    const trending = trendingRaw.filter((w) => w.id !== wotdId).slice(0, 16);
    const fresh = freshRaw.filter((w) => w.id !== wotdId).slice(0, 8);

    let notificationsOn = true;
    let unreadCount = 0;
    let hasTaste = tasteIds.length >= 3;
    if (userId) {
      try {
        const sql = await getSql();
        await ensureNotifications(userId, pairs);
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
      premium: [],
      live: [],
      recent,
      tablet: tabletRaw,
      categories,
      collections,
      pairs,
      creators: marketOn ? creators : [],
      unreadCount,
      hasTaste,
      notificationsOn,
      marketplaceOn: marketOn,
    };
    };
    return context.userId ? run() : cachedPublicRead(`home:${JSON.stringify(data ?? {})}`, PUBLIC_READ_TTL_MS, run);

  });

export const getAppConfig = createServerFn({ method: "GET" }).handler(
  async (): Promise<AppConfig> =>
    cachedPublicRead("app-config", SETTINGS_TTL_MS, async () => {
      // Premium is disabled, so this payload is fully public. Read all config in
      // one round-trip instead of waking Postgres for each individual setting.
      const sql = await getSql();
      const keys = [
        "feature_flags",
        "free_download_mode",
        "maintenance_mode",
        "ads_enabled",
        "daily_download_limit",
        "adsense_client",
        "adsense_banner_slot",
        "adsense_feed_slot",
        "adsense_anchor_slot",
      ];
      const rows = await sql.query<{ key: string; value: unknown }>(
        `select key, value from app_settings where key = any($1::text[])`,
        [keys],
      );
      const values = new Map(rows.map((row) => [row.key, row.value]));
      const flags = {
        ...parseJson<FeatureFlags>(values.get("feature_flags"), {
          creator_marketplace_enabled: false,
          premium_enabled: false,
          rewarded_downloads_enabled: false,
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
      const mode = read<string>("free_download_mode", "direct");
      return {
        freeDownloadMode: mode === "rewarded_ad" ? "rewarded_ad" : "direct",
        maintenanceMode: read<boolean>("maintenance_mode", false),
        adsEnabled: read<boolean>("ads_enabled", false),
        rewardedDownloadsEnabled: flags.rewarded_downloads_enabled,
        dailyDownloadLimit: read<number>("daily_download_limit", 40),
        featureFlags: flags,
        premiumPlans: PREMIUM_PLANS,
        isPremium: false,
        adsenseClient: read<string>("adsense_client", ""),
        adsenseBannerSlot: read<string>("adsense_banner_slot", ""),
        adsenseFeedSlot: read<string>("adsense_feed_slot", ""),
        adsenseAnchorSlot: read<string>("adsense_anchor_slot", ""),
      };
    }),
);

export const getExploreMeta = createServerFn({ method: "GET" }).handler(async (): Promise<ExploreMeta> => cachedPublicRead("explore-meta", PUBLIC_READ_TTL_MS, async () => {
  const categories = await fetchCategories();
  const popularRows = await settle(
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
      sort: z.enum(["latest", "trending", "downloads", "favorites"]).optional(),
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
      sort: z.enum(["trending", "latest", "popular"]).optional(),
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

export const getCollectionPage = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: z.string() }))
  .handler(async ({ context, data }) => {
    const run = async () => {
      const collections = await fetchCollections();
      const collection = collections.find((c) => c.slug === data.slug) ?? null;
      if (!collection) return { collection: null, items: [] as WallpaperCard[] };
      const sql = await getSql();
      const ids = await sql.query<{ wallpaper_id: string }>(
        `select wallpaper_id from collection_wallpapers
         where collection_id = $1 order by sort_order asc`,
        [collection.id],
      );
      const items = await fetchCardsByIds(
        ids.map((r) => r.wallpaper_id),
        context.userId,
      );
      return { collection, items };
    };
    return context.userId ? run() : cachedPublicRead(`collection:${data.slug}`, PUBLIC_READ_TTL_MS, run);

  });

export const getWallpaper = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ context, data }) => {
    // No try/catch: "missing" must mean the row is absent, not that the read
    // failed. A caught failure here used to render a 404 the CDN would cache.
    const run = async () => {
    const ref = await lookupWallpaperRef(data.id);
    if (!ref) return { wallpaper: null, related: [] as WallpaperCard[], pair: null, status: "missing" as const };
    if (ref.status === "removed" || ref.status === "rejected") {
      return { wallpaper: null, related: [] as WallpaperCard[], pair: null, status: "gone" as const };
    }
    const canonical = ref.slug || ref.id;
    const detail = await fetchDetail(ref.id, context.userId);
    if (!detail) return { wallpaper: null, related: [] as WallpaperCard[], pair: null, status: "missing" as const };
    const related = await fetchSimilarCards(context.userId, detail, 8);
    const pair = await fetchPairForWallpaper(ref.id, context.userId, detail, related);
    return {
      wallpaper: detail,
      related,
      pair,
      status: "ok" as const,
      canonicalSlug: canonical,
    };
    };
    return context.userId ? run() : cachedPublicRead(`wallpaper:${data.id}`, PUBLIC_READ_TTL_MS, run);

  });

type PfpSort = "trending" | "latest" | "downloads" | "favorites";

function pfpOrder(sort?: PfpSort): "trending" | "fresh" | "downloads" | "favorites" {
  if (sort === "latest") return "fresh";
  if (sort === "downloads") return "downloads";
  if (sort === "favorites") return "favorites";
  return "trending";
}

export const getPfpIndex = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      q: z.string().optional(),
      sort: z.enum(["trending", "latest", "downloads", "favorites"]).optional(),
      page: z.number().int().min(1).optional(),
    }).optional(),
  )
  .handler(async ({ context, data }) => {
    const page = data?.page ?? 1;
    const sort: PfpSort = data?.sort ?? "trending";
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      const [categories, rows] = await Promise.all([
        fetchPfpCategories(),
        fetchPfpCardList(context.userId, {
          order: pfpOrder(sort),
          limit: PAGE_SIZE + 1,
          offset,
          search: data?.q,
        }),
      ]);
      const hasMore = rows.length > PAGE_SIZE;
      const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
      return { categories, items, page, q: data?.q, sort, hasMore };
    };
    return context.userId
      ? run()
      : cachedPublicRead(`pfps:index:${JSON.stringify(data ?? {})}`, PUBLIC_READ_TTL_MS, run);
  });

export const getPfpCategoryPage = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      slug: z.string(),
      sort: z.enum(["trending", "latest", "downloads", "favorites"]).optional(),
      page: z.number().int().min(1).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const page = data.page ?? 1;
    const sort: PfpSort = data.sort ?? "trending";
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      const categories = requireCategories(await fetchPfpCategories());
      const category = categories.find((item) => item.slug === data.slug) ?? null;
      if (!category) return { category: null, categories, items: [] as WallpaperCard[], page, sort, hasMore: false };
      const rows = await fetchPfpCardList(context.userId, {
        order: pfpOrder(sort),
        limit: PAGE_SIZE + 1,
        offset,
        categoryId: category.id,
      });
      const hasMore = rows.length > PAGE_SIZE;
      const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
      return { category, categories, items, page, sort, hasMore };
    };
    return context.userId
      ? run()
      : cachedPublicRead(`pfps:category:${data.slug}:${page}:${sort}`, PUBLIC_READ_TTL_MS, run);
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
      q: z.string().max(80).optional(),
      sort: z.enum(["trending", "latest", "popular"]).optional(),
      page: z.number().int().min(1).optional(),
    }).optional(),
  )
  .handler(async ({ context, data }) => {
    const page = data?.page ?? 1;
    const sort = data?.sort ?? "trending";
    const q = data?.q?.trim().slice(0, 80) || undefined;
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      const [categories, rows, total] = await Promise.all([
        fetchPfpCategories("banner"),
        fetchPfpCardList(context.userId, {
          order: catalogOrder(sort),
          limit: PAGE_SIZE + 1,
          offset,
          kind: "banner",
          // Matches title, theme name and tags, like PFP search.
          search: q,
        }),
        // Search results are noindex, so the catalogue size is only needed
        // for the plain index.
        q ? Promise.resolve(0) : countKind("banner"),
      ]);
      const hasMore = rows.length > PAGE_SIZE;
      const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
      return { categories, items, page, sort, hasMore, total, q };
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
      sort: z.enum(["trending", "latest", "popular"]).optional(),
      page: z.number().int().min(1).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const page = data.page ?? 1;
    const sort = data.sort ?? "trending";
    const offset = (page - 1) * PAGE_SIZE;
    const run = async () => {
      // Banner categories are only those that have banners; an empty list is a
      // real answer here, so unlike wallpapers it is not treated as an outage.
      const categories = await fetchPfpCategories("banner");
      const category = categories.find((item) => item.slug === data.slug) ?? null;
      if (!category) return { category: null, categories, items: [] as WallpaperCard[], page, sort, hasMore: false, total: 0 };
      const [rows, total] = await Promise.all([
        fetchPfpCardList(context.userId, {
          order: catalogOrder(sort),
          limit: PAGE_SIZE + 1,
          offset,
          categoryId: category.id,
          kind: "banner",
        }),
        countKind("banner", category.id),
      ]);
      const hasMore = rows.length > PAGE_SIZE;
      const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
      return { category, categories, items, page, sort, hasMore, total };
    };
    return context.userId
      ? run()
      : cachedPublicRead(`banners:category:${data.slug}:${page}:${sort}`, PUBLIC_READ_TTL_MS, run);
  });

export const getBanner = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ context, data }) => {
    const run = async () => {
      const ref = await lookupPfpRef(data.id, "banner");
      if (!ref) return { banner: null, related: [] as WallpaperCard[], status: "missing" as const };
      if (ref.status === "removed" || ref.status === "rejected") {
        return { banner: null, related: [] as WallpaperCard[], status: "gone" as const };
      }
      const banner = await fetchPfpDetail(ref.id, context.userId, "banner");
      if (!banner) return { banner: null, related: [] as WallpaperCard[], status: "missing" as const };
      const related = await fetchSimilarPfpCards(context.userId, banner, 6, "banner");
      return { banner, related, status: "ok" as const, canonicalSlug: ref.slug || ref.id };
    };
    return context.userId ? run() : cachedPublicRead(`banner:${data.id}`, PUBLIC_READ_TTL_MS, run);
  });

export const getBannerSitemapData = createServerFn({ method: "GET" }).handler(async () =>
  cachedPublicRead("banner-sitemap", PUBLIC_READ_TTL_MS, () => fetchPfpSitemapEntries("banner")),
);

/** Approved banners (optionally in one category), for the "not enough yet" gate. */
async function countKind(kind: "banner", categoryId?: string): Promise<number> {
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

export const getPublicSeo = createServerFn({ method: "GET" }).handler(async () => cachedPublicRead("public-seo", PUBLIC_READ_TTL_MS, readSeoSettings));

export const getSitemapData = createServerFn({ method: "GET" }).handler(async () => cachedPublicRead("sitemap", PUBLIC_READ_TTL_MS, fetchSitemapEntries));

export const getSeoRedirect = createServerFn({ method: "GET" })
  .validator(z.object({ path: z.string() }))
  .handler(async ({ data }) => cachedPublicRead(`seo-redirect:${data.path}`, PUBLIC_READ_TTL_MS, () => fetchSeoRedirect(data.path)));

export const toggleFavorite = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ wallpaperId: z.string() }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const existing = await sql.query<{ wallpaper_id: string }>(
      `select wallpaper_id from favorites where user_id = $1 and wallpaper_id = $2`,
      [context.userId, data.wallpaperId],
    );
    if (existing[0]) {
      await sql.query(`delete from favorites where user_id = $1 and wallpaper_id = $2`, [
        context.userId,
        data.wallpaperId,
      ]);
      await sql.query(
        `update wallpapers set favorite_count = greatest(favorite_count - 1, 0) where id = $1`,
        [data.wallpaperId],
      );
      return { isFavorite: false };
    }
    await sql.query(`insert into favorites (user_id, wallpaper_id) values ($1, $2) on conflict do nothing`, [
      context.userId,
      data.wallpaperId,
    ]);
    await sql.query(`update wallpapers set favorite_count = favorite_count + 1 where id = $1`, [data.wallpaperId]);
    return { isFavorite: true };
  });

export const listFavorites = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ offset: z.number().int().min(0).optional() }).optional())
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const offset = data?.offset ?? 0;
    const rows = await sql.query<{ wallpaper_id: string }>(
      `select wallpaper_id from favorites where user_id = $1
       order by created_at desc limit 24 offset $2`,
      [context.userId, offset],
    );
    const ids = rows.map((row) => row.wallpaper_id);
    const [wallpapers, pfps] = await Promise.all([
      fetchCardsByIds(ids, context.userId),
      fetchPfpCardsByIds(ids, context.userId),
    ]);
    const byId = new Map<string, FavoriteItem>([
      ...wallpapers.map((item) => [item.id, { ...item, contentType: "wallpaper" as const }] as const),
      ...pfps.map((item) => [item.id, { ...item, contentType: "pfp" as const }] as const),
    ]);
    const items = ids.map((id) => byId.get(id)).filter((item): item is FavoriteItem => Boolean(item));
    return { items, offset: offset + rows.length, hasMore: rows.length === 24 };
  });

export const getPremiumStatus = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .handler(async ({ context }) => ({ isPremium: await isPremiumUser(context.userId) }));

export const activatePreviewPremium = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ productId: z.string() }))
  .handler(async () => ({ ok: false as const }));

export const createAdSession = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ wallpaperId: z.string() }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const id = crypto.randomUUID();
    await sql.query(
      `insert into download_authorizations (id, user_id, wallpaper_id, expires_at, reason)
       values ($1, $2, $3, now() + interval '20 minutes', 'rewarded')`,
      [id, context.userId, data.wallpaperId],
    );
    return { adSessionId: id };
  });

export const requestDownload = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      wallpaperId: z.string(),
      source: z.string().optional(),
      adSessionId: z.string().optional(),
      guestId: z.string().max(64).optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<DownloadRequestResult> => {
    const userId = context.userId;
    // Wallpapers, PFPs and banners share the download flow; each lookup only
    // matches its own kind, so try all three.
    const detail =
      (await fetchDetail(data.wallpaperId, userId)) ??
      (await fetchPfpDetail(data.wallpaperId, userId)) ??
      (await fetchPfpDetail(data.wallpaperId, userId, "banner"));
    if (!detail) return { status: "error", message: "Not found" };

    const sql = await getSql();
    const premium = await isPremiumUser(userId);
    const mode = await setting<string>("free_download_mode", "direct");
    const flags = await readFlags();
    const guestId = !userId ? data.guestId?.trim() : undefined;
    const guestUserId =
      guestId && /^[a-zA-Z0-9_-]{8,64}$/.test(guestId) ? `guest:${guestId}` : null;

    if (detail.accessType === "premium" && !premium && flags.premium_enabled) {
      return { status: userId ? "needs_premium" : "needs_auth" };
    }

    // Free wallpapers are intentionally downloadable without an account.
    // Signed-in users keep rewarded-ad and authorization behavior, with no daily download cap.
    if (userId) {
      if (!premium && mode === "rewarded_ad" && flags.rewarded_downloads_enabled && !data.adSessionId) {
        return { status: "needs_ad" };
      }

      if (data.adSessionId) {
        const auth = await sql.query<{ id: string }>(
          `select id from download_authorizations
           where id = $1 and user_id = $2 and wallpaper_id = $3
             and consumed_at is null and expires_at > now()
           limit 1`,
          [data.adSessionId, userId, data.wallpaperId],
        );
        if (!auth[0]) return { status: "needs_ad" };
        await sql.query(`update download_authorizations set consumed_at = now() where id = $1`, [auth[0].id]);
      }

    }

    if (!userId) {
      if (!guestUserId) return { status: "needs_auth" };
      const recent = await sql.query<{ n: number }>(
        `select count(*)::int as n from downloads
         where user_id = $1 and downloaded_at > now() - interval '1 day'`,
        [guestUserId],
      );
      if ((recent[0]?.n ?? 0) >= 3) return { status: "needs_auth" };
    }

    const assets = await sql.query<{ path: string; mime: string; storage: string | null; storage_key: string | null }>(
      `select a.path, a.mime, m.storage, m.storage_key
       from wallpaper_assets a
       left join media_files m
         on a.path like '/api/media/%'
        and m.id = substring(a.path from 12)
       where a.wallpaper_id = $1 and a.kind = 'original'
       limit 1`,
      [data.wallpaperId],
    );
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
      const downloadType = premium ? "premium" : data.adSessionId ? "rewarded" : "free";
      await sql.query(
        `insert into downloads (id, user_id, wallpaper_id, download_type, source, is_premium_user, authorization_id)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          crypto.randomUUID(),
          userId,
          data.wallpaperId,
          downloadType,
          data.source ?? "details",
          premium,
          data.adSessionId ?? null,
        ],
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
  .middleware([optionalAuthMiddleware])
  .handler(async ({ context }): Promise<AdContext> => {
    // Was eight sequential single-row reads. Ads are off, so this payload has
    // no per-user part beyond `isPremium`; read the whole set in one go.
    const values = await cachedPublicRead("ad-context", SETTINGS_TTL_MS, async () => {
      const sql = await getSql();
      const rows = await sql.query<{ key: string; value: unknown }>(
        `select key, value from app_settings where key = any($1::text[])`,
        [[
          "ads_enabled",
          "ad_mediation",
          "adsense_client",
          "adsense_banner_slot",
          "adsense_feed_slot",
          "adsense_anchor_slot",
          "ads_display_ecpm",
          "ads_rewarded_ecpm",
        ]],
      );
      return Object.fromEntries(rows.map((row) => [row.key, row.value] as const));
    });
    const read = <T,>(key: string, fallback: T): T => parseJson<T>(values[key], fallback);
    const adsEnabled = read<boolean>("ads_enabled", false);
    const premium = await isPremiumUser(context.userId);
    return {
      showAds: adsEnabled && !premium,
      adsEnabled,
      isPremium: premium,
      adsenseClient: read<string>("adsense_client", ""),
      adsenseBannerSlot: read<string>("adsense_banner_slot", ""),
      adsenseFeedSlot: read<string>("adsense_feed_slot", ""),
      adsenseAnchorSlot: read<string>("adsense_anchor_slot", ""),
      displayEcpm: read<number>("ads_display_ecpm", 4.5),
      rewardedEcpm: read<number>("ads_rewarded_ecpm", 14),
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
    const [wallpapers, pfps] = await Promise.all([
      fetchCardsByIds(ids, context.userId),
      fetchPfpCardsByIds(ids, context.userId),
    ]);
    const byId = new Map<string, { card: WallpaperCard; contentType: "wallpaper" | "pfp" }>([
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

export const deleteAccountData = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await cleanupAccountData(context.userId);
    return { ok: true as const };
  });

export const getPairPage = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: z.string() }))
  .handler(async ({ context, data }) => {
    const run = async () => {
    try {
      return { pair: await fetchPairBySlug(data.slug, context.userId) };
    } catch (err) {
      console.error("[pair]", err);
      return { pair: null };
    }
    };
    return context.userId ? run() : cachedPublicRead(`pair:${data.slug}`, PUBLIC_READ_TTL_MS, run);

  });
