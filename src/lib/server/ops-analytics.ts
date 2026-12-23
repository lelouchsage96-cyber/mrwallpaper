import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { itemPath } from "@/lib/item-path";
import { resolveOwnedThumb } from "@/lib/media";

class ForbiddenError extends Error {
  readonly status = 403;
  constructor() {
    super("Forbidden");
    this.name = "ForbiddenError";
  }
}

async function requireAdmin(userId: string) {
  const sql = await getSql();
  const rows = await sql.query<{ role: string; status: string }>(
    `select role, status from profiles where user_id = $1 limit 1`,
    [userId],
  );
  const row = rows[0];
  if (!row || row.status !== "active" || row.role !== "admin") throw new ForbiddenError();
  return sql;
}

export type AnalyticsOverview = {
  days: number;
  metrics: {
    downloads: number;
    favorites: number;
    favoriteRemoves: number;
    netFavorites: number;
    shares: number;
    searches: number;
    searchMisses: number;
    searchMissRate: number;
    shopClicks: number;
  };
  daily: Array<{ day: string; downloads: number }>;
  topWallpapers: Array<{ id: string; path: string; title: string; downloads: number; favorites: number; shares: number }>;
  topSearches: Array<{ query: string; searches: number }>;
  missedSearches: Array<{ query: string; searches: number }>;
  topCategories: Array<{ category: string; actions: number; downloads: number; favorites: number; shares: number }>;
  /** Where downloads came from: utm_source, else the referrer's host, else "direct". */
  downloadSources: Array<{ source: string; downloads: number }>;
  /** Downloads by screen size: mobile, tablet or desktop. */
  downloadDevices: Array<{ device: string; downloads: number }>;
  /** Shop clicks by placement (header, download_sheet, footer_fourthwall). */
  shopClicksByPlacement: Array<{ placement: string; clicks: number }>;
  /** Wallpapers made with /create: total, by kind (verse, quote, name), and by
   * which link brought the visitor there (the page's `from` parameter). */
  makerDownloads: {
    total: number;
    byMode: Array<{ mode: string; downloads: number }>;
    byEntry: Array<{ entry: string; downloads: number }>;
  };
};

function tally<K extends string>(rows: Array<Record<K, string> & { downloads: number }>, key: K) {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row[key], (counts.get(row[key]) ?? 0) + (Number(row.downloads) || 0));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

export const getOpsAnalytics = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional() }).optional())
  .handler(async ({ context, data }): Promise<AnalyticsOverview> => {
    const sql = await requireAdmin(context.userId);
    const days = data?.days ?? 30;
    const params = [days];
    const windowSql = `occurred_at >= now() - ($1::int * interval '1 day')`;

    const [
      metricRows,
      dailyRows,
      wallpaperRows,
      searchRows,
      missedSearchRows,
      categoryRows,
      sourceRows,
      deviceRows,
      shopRows,
      makerRows,
    ] = await Promise.all([
      sql.query<{
        downloads: number;
        favorites: number;
        favorite_removes: number;
        shares: number;
        searches: number;
        search_misses: number;
        shop_clicks: number;
      }>(
        `select
           count(*) filter (where event_name = 'download')::int as downloads,
           count(*) filter (where event_name = 'favorite_add')::int as favorites,
           count(*) filter (where event_name = 'favorite_remove')::int as favorite_removes,
           count(*) filter (where event_name = 'share')::int as shares,
           count(*) filter (where event_name = 'search')::int as searches,
           count(*) filter (where event_name = 'search_zero_results')::int as search_misses,
           count(*) filter (where event_name = 'shop_click')::int as shop_clicks
         from analytics_events where ${windowSql}`,
        params,
      ),
      sql.query<{ day: string; downloads: number }>(
        `select to_char(date_trunc('day', occurred_at), 'YYYY-MM-DD') as day,
                count(*)::int as downloads
         from analytics_events
         where ${windowSql} and event_name = 'download'
         group by 1 order by 1 asc`,
        params,
      ),
      sql.query<{ id: string; slug: string | null; canonical_path: string | null; title: string; downloads: number; favorites: number; shares: number }>(
        `select w.id, w.slug, w.canonical_path, w.title,
                count(*) filter (where e.event_name = 'download')::int as downloads,
                count(*) filter (where e.event_name = 'favorite_add')::int as favorites,
                count(*) filter (where e.event_name = 'share')::int as shares
         from analytics_events e
         join wallpapers w on w.id = e.wallpaper_id or w.slug = e.wallpaper_id
         where e.occurred_at >= now() - ($1::int * interval '1 day')
           and e.event_name in ('download','favorite_add','share')
         group by w.id, w.slug, w.canonical_path, w.title
         order by downloads desc, favorites desc, shares desc
         limit 10`,
        params,
      ),
      sql.query<{ query: string; searches: number }>(
        `select search_query as query, count(*)::int as searches
         from analytics_events
         where ${windowSql} and event_name = 'search' and search_query is not null
         group by search_query order by searches desc limit 10`,
        params,
      ),
      sql.query<{ query: string; searches: number }>(
        `select search_query as query, count(*)::int as searches
         from analytics_events
         where ${windowSql} and event_name = 'search_zero_results' and search_query is not null
         group by search_query order by searches desc limit 10`,
        params,
      ),
      sql.query<{ category: string; actions: number; downloads: number; favorites: number; shares: number }>(
        `select coalesce(nullif(category_slug, ''), 'uncategorized') as category,
                count(*)::int as actions,
                count(*) filter (where event_name = 'download')::int as downloads,
                count(*) filter (where event_name = 'favorite_add')::int as favorites,
                count(*) filter (where event_name = 'share')::int as shares
         from analytics_events
         where ${windowSql}
           and event_name in ('download','favorite_add','share')
           and category_slug is not null
         group by 1
         order by actions desc
         limit 10`,
        params,
      ),
      sql.query<{ source: string; downloads: number }>(
        `select coalesce(nullif(source, ''), 'direct') as source, count(*)::int as downloads
         from analytics_events
         where ${windowSql} and event_name = 'download'
         group by 1 order by downloads desc limit 8`,
        params,
      ),
      sql.query<{ device: string; downloads: number }>(
        `select coalesce(nullif(device_type, ''), 'unknown') as device, count(*)::int as downloads
         from analytics_events
         where ${windowSql} and event_name = 'download'
         group by 1 order by downloads desc`,
        params,
      ),
      sql.query<{ placement: string; clicks: number }>(
        `select coalesce(nullif(source, ''), 'unknown') as placement, count(*)::int as clicks
         from analytics_events
         where ${windowSql} and event_name = 'shop_click'
         group by 1 order by clicks desc`,
        params,
      ),
      sql.query<{ mode: string; entry: string; downloads: number }>(
        `select coalesce(nullif(source, ''), 'unknown') as mode,
                coalesce(nullif(metadata->>'from', ''), 'direct') as entry,
                count(*)::int as downloads
         from analytics_events
         where ${windowSql} and event_name = 'maker_download'
         group by 1, 2`,
        params,
      ),
    ]);

    const m = metricRows[0];
    return {
      days,
      metrics: {
        downloads: Number(m?.downloads) || 0,
        favorites: Number(m?.favorites) || 0,
        favoriteRemoves: Number(m?.favorite_removes) || 0,
        netFavorites: Math.max(0, (Number(m?.favorites) || 0) - (Number(m?.favorite_removes) || 0)),
        shares: Number(m?.shares) || 0,
        searches: Number(m?.searches) || 0,
        searchMisses: Number(m?.search_misses) || 0,
        searchMissRate: Number(m?.searches) > 0 ? ((Number(m?.search_misses) || 0) / Number(m?.searches)) * 100 : 0,
        shopClicks: Number(m?.shop_clicks) || 0,
      },
      daily: dailyRows.map((r) => ({
        day: r.day,
        downloads: Number(r.downloads) || 0,
      })),
      topWallpapers: wallpaperRows.map((r) => ({
        id: r.id,
        path: itemPath(r),
        title: r.title,
        downloads: Number(r.downloads) || 0,
        favorites: Number(r.favorites) || 0,
        shares: Number(r.shares) || 0,
      })),
      topSearches: searchRows.map((r) => ({ query: r.query, searches: Number(r.searches) || 0 })),
      missedSearches: missedSearchRows.map((r) => ({ query: r.query, searches: Number(r.searches) || 0 })),
      topCategories: categoryRows.map((r) => ({
        category: r.category,
        actions: Number(r.actions) || 0,
        downloads: Number(r.downloads) || 0,
        favorites: Number(r.favorites) || 0,
        shares: Number(r.shares) || 0,
      })),
      downloadSources: sourceRows.map((r) => ({ source: r.source, downloads: Number(r.downloads) || 0 })),
      downloadDevices: deviceRows.map((r) => ({ device: r.device, downloads: Number(r.downloads) || 0 })),
      shopClicksByPlacement: shopRows.map((r) => ({ placement: r.placement, clicks: Number(r.clicks) || 0 })),
      makerDownloads: {
        total: makerRows.reduce((sum, r) => sum + (Number(r.downloads) || 0), 0),
        byMode: tally(makerRows, "mode").map(([mode, downloads]) => ({ mode, downloads })),
        byEntry: tally(makerRows, "entry").map(([entry, downloads]) => ({ entry, downloads })),
      },
    };
  });

export type TodayStats = {
  visitorsToday: number;
  visitorsYesterday: number;
  /** Average visitors per day over the 7 days before today. */
  visitorsWeekAverage: number;
  visitsToday: number;
  downloadsToday: number;
  topToday: Array<{ id: string; path: string; title: string; thumbnailUrl: string; downloads: number; saves: number; shares: number }>;
};

/** Today's visitors and top wallpapers for the admin dashboard. Days follow
 * Nepal time. Visitors are distinct anonymous browser ids that sent any event
 * that day; every first page of a browser session sends one. */
export const getOpsTodayStats = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<TodayStats> => {
    const sql = await requireAdmin(context.userId);
    const tz = "Asia/Kathmandu";
    const todayStart = `(date_trunc('day', now() at time zone $1) at time zone $1)`;
    const [countRows, topRows] = await Promise.all([
      sql.query<{ today: number; yesterday: number; week: number; visits: number; downloads: number }>(
        `select
           count(distinct coalesce(visitor_id, session_id)) filter (where occurred_at >= ${todayStart})::int as today,
           count(distinct coalesce(visitor_id, session_id)) filter (
             where occurred_at >= ${todayStart} - interval '1 day' and occurred_at < ${todayStart})::int as yesterday,
           (select count(*)::int from (
              select distinct (occurred_at at time zone $1)::date as d, coalesce(visitor_id, session_id) as v
              from analytics_events
              where occurred_at >= ${todayStart} - interval '7 days' and occurred_at < ${todayStart}
                and coalesce(visitor_id, session_id) is not null) x) as week,
           count(distinct session_id) filter (where occurred_at >= ${todayStart})::int as visits,
           count(*) filter (where occurred_at >= ${todayStart} and event_name = 'download')::int as downloads
         from analytics_events
         where occurred_at >= ${todayStart} - interval '1 day'`,
        [tz],
      ),
      sql.query<{ id: string; slug: string | null; canonical_path: string | null; title: string; thumbnail_url: string | null; downloads: number; saves: number; shares: number }>(
        `select w.id, w.slug, w.canonical_path, w.title,
                (select a.path from wallpaper_assets a
                  where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url,
                count(*) filter (where e.event_name = 'download')::int as downloads,
                count(*) filter (where e.event_name = 'favorite_add')::int as saves,
                count(*) filter (where e.event_name = 'share')::int as shares
         from analytics_events e
         join wallpapers w on w.id = e.wallpaper_id or w.slug = e.wallpaper_id
         where e.occurred_at >= ${todayStart}
           and e.event_name in ('download', 'favorite_add', 'share')
         group by w.id, w.slug, w.canonical_path, w.title
         order by downloads desc, saves desc, shares desc
         limit 5`,
        [tz],
      ),
    ]);
    const c = countRows[0];
    return {
      visitorsToday: Number(c?.today) || 0,
      visitorsYesterday: Number(c?.yesterday) || 0,
      visitorsWeekAverage: Math.round((Number(c?.week) || 0) / 7),
      visitsToday: Number(c?.visits) || 0,
      downloadsToday: Number(c?.downloads) || 0,
      topToday: topRows.map((r) => ({
        id: r.id,
        path: itemPath(r),
        title: r.title,
        thumbnailUrl: resolveOwnedThumb(r.id, r.thumbnail_url, r.slug),
        downloads: Number(r.downloads) || 0,
        saves: Number(r.saves) || 0,
        shares: Number(r.shares) || 0,
      })),
    };
  });
