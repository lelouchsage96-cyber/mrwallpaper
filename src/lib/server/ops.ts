import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import type {
  FeatureFlags,
  OpsCategoryRow,
  OpsFeaturedRow,
  OpsOverview,
  OpsReportRow,
  OpsRequestRow,
  OpsRole,
  OpsSession,
  OpsSettings,
  OpsSubmissionRow,
  OpsUserRow,
  OpsWallpaperRow,
} from "@/lib/types";
import { notify, notifyTasteSubscribersForWallpaper, notifyWallpaperOfDay } from "./notify";
import { itemPath } from "@/lib/item-path";
import { mayOpenMockups } from "@/lib/mockup-access";
import { resolveOwnedThumb } from "@/lib/media";
import { mergeMediation, type AdNetworkConfig } from "@/lib/ads";
import { parseDeviceType } from "@/lib/device";
import { storageBackend } from "./storage";
import { configureR2, pingR2, r2Config, r2Configured } from "./r2";
import { uniqueWallpaperSlug, readSeoSettings, recordSeoRedirect } from "./queries";
import { slugify } from "@/lib/seo";
import { buildWallpaperSeoFields, normalizeTag } from "@/lib/wallpaper-seo";
import {
  supabaseHasKey,
  supabaseProjectRef,
  supabaseProjectUrl,
} from "./supabase";
import { invalidatesPublicContent } from "./public-cache";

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

function toBool(v: boolean | number | null | undefined): boolean {
  return v === true || v === 1;
}

function submissionAspectLabel(width: number, height: number): string {
  if (!width || !height) return "1:1";
  const ratio = width / height;
  const presets: Array<[number, string]> = [
    [9 / 16, "9:16"],
    [16 / 9, "16:9"],
    [1, "1:1"],
    [4 / 3, "4:3"],
    [3 / 4, "3:4"],
    [3 / 2, "3:2"],
    [2 / 3, "2:3"],
  ];
  return presets.find(([value]) => Math.abs(ratio - value) < 0.045)?.[1] ?? `${width}:${height}`;
}

async function attachSubmissionTags(wallpaperId: string, rawTags: unknown) {
  const sql = await getSql();
  const tags = parseJson<string[]>(rawTags, [])
    .map((tag) => normalizeTag(tag))
    .filter((tag) => tag.length >= 2)
    .slice(0, 18);
  const seen = new Set<string>();
  for (const tag of tags) {
    const tagSlug = slugify(tag).slice(0, 32);
    if (!tagSlug || seen.has(tagSlug)) continue;
    seen.add(tagSlug);
    const tagId = `tag-${tagSlug}`.slice(0, 40);
    await sql.query(
      `insert into tags (id, slug, name) values ($1, $2, $3)
       on conflict (slug) do update set name = excluded.name`,
      [tagId, tagSlug, tag],
    );
    const saved = await sql.query<{ id: string }>(
      `select id from tags where slug = $1 limit 1`,
      [tagSlug],
    );
    if (saved[0]?.id) {
      await sql.query(
        `insert into wallpaper_tags (wallpaper_id, tag_id) values ($1, $2) on conflict do nothing`,
        [wallpaperId, saved[0].id],
      );
    }
  }
}

class ForbiddenError extends Error {
  readonly status = 403;
  constructor() {
    super("Forbidden");
    this.name = "ForbiddenError";
  }
}

async function ensureProfileRow(userId: string) {
  const sql = await getSql();
  await sql.query(
    `insert into profiles (user_id) values ($1) on conflict (user_id) do nothing`,
    [userId],
  );
}

async function loadRole(userId: string): Promise<{ role: OpsRole; status: string }> {
  const sql = await getSql();
  await ensureProfileRow(userId);
  const rows = await sql.query<{ role: OpsRole; status: string }>(
    `select role, status from profiles where user_id = $1 limit 1`,
    [userId],
  );
  return rows[0] ?? { role: "user", status: "active" };
}

async function adminExists(): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql.query<{ n: number }>(
    `select count(*)::int as n from profiles where role in ('admin', 'moderator')`,
  );
  return (rows[0]?.n ?? 0) > 0;
}

async function requireOps(userId: string, adminOnly = false): Promise<OpsRole> {
  const { role, status } = await loadRole(userId);
  if (status !== "active") throw new ForbiddenError();
  if (adminOnly && role !== "admin") throw new ForbiddenError();
  if (role !== "admin" && role !== "moderator") throw new ForbiddenError();
  return role;
}

function thumb(path: string | null, id: string, slug?: string | null) {
  return resolveOwnedThumb(id, path, slug);
}

const MOCKUP_LINK = {
  href: "/mockups/",
  label: "Mockup studio",
  hint: "Turn wallpapers into phone mockups.",
};

/** Role, status and the mockup page switch in one read, as every signed-in visit to Profile asks for them. */
async function loadRoleAndTools(userId: string): Promise<{ role: OpsRole; status: string; granted: boolean }> {
  const sql = await getSql();
  await ensureProfileRow(userId);
  const rows = await sql.query<{ role: OpsRole; status: string; granted: boolean }>(
    `select p.role, p.status,
            exists (select 1 from mockup_access m where m.user_id = p.user_id) as granted
     from profiles p where p.user_id = $1 limit 1`,
    [userId],
  );
  return rows[0] ?? { role: "user", status: "active", granted: false };
}

/** What Profile shows about Pro. Read from the site's storage, not the database. */
async function proBadge(userId: string, role: OpsRole, status: string): Promise<Pick<OpsSession, "pro">> {
  try {
    const { keepRole, viewerAccess, visitorCatalog } = await import("./pro.server");
    await keepRole(userId, role, status);
    const catalog = await visitorCatalog();
    if (!catalog?.open) return {};
    const { member, pro, until } = await viewerAccess(userId);
    return { pro: { active: pro, until, price: catalog.price, status: member?.status ?? "none" } };
  } catch (error) {
    console.error("[pro] profile", error);
    return {};
  }
}

export const getOpsSession = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<OpsSession> => {
    const { role, status, granted } = await loadRoleAndTools(context.userId);
    const exists = await adminExists();
    const active = status === "active";
    const canModerate = active && (role === "admin" || role === "moderator");
    return {
      role,
      canClaim: active && !exists,
      canModerate,
      canAdmin: active && role === "admin",
      // A member can have the mockup page too, with none of the rights above.
      ...(mayOpenMockups({ role, status, granted }) ? { tools: [MOCKUP_LINK] } : {}),
      ...(await proBadge(context.userId, role, status)),
    };
  });

export const getOpsOverview = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<OpsOverview> => {
    await requireOps(context.userId);
    const sql = await getSql();
    const [wp, dl, rp, submissions, users, sub, fav, series, top, mix, adsToday, adsAll, adsNet, requestsOpen] = await Promise.all([
      sql.query<{ n: number; approved: number; premium: number; pending: number }>(
        `select count(*)::int as n,
                count(*) filter (where status = 'approved')::int as approved,
                count(*) filter (where access_type = 'premium')::int as premium,
                count(*) filter (where status in ('pending', 'draft'))::int as pending
         from wallpapers
         where canonical_path is null or (canonical_path not like '/pfp/%' and canonical_path not like '/banner/%')`,
      ),
      sql.query<{ today: number; yesterday: number; all: number }>(
        `select
           count(*) filter (where downloaded_at >= now() - interval '1 day')::int as today,
           count(*) filter (
             where downloaded_at >= now() - interval '2 day'
               and downloaded_at < now() - interval '1 day'
           )::int as yesterday,
           count(*)::int as all
         from downloads`,
      ),
      sql.query<{ n: number }>(
        `select count(*)::int as n from reports where status = 'open'`,
      ),
      sql.query<{ n: number }>(
        `select count(*)::int as n from wallpaper_submissions where status = 'pending'`,
      ),
      sql.query<{ n: number }>(`select count(*)::int as n from profiles`),
      sql.query<{ n: number }>(
        `select count(*)::int as n from subscriptions
         where status in ('active', 'grace')
           and (expires_at is null or expires_at > now())`,
      ),
      // Saves: one per person per item, however many of their boards hold it.
      sql.query<{ n: number }>(
        `select count(*)::int as n from (select distinct b.user_id, i.wallpaper_id from board_items i join boards b on b.id = i.board_id) s`,
      ),
      sql.query<{
        date: string;
        total: number;
        free: number;
        rewarded: number;
        premium: number;
      }>(
        `select to_char(d::date, 'YYYY-MM-DD') as date,
                count(dl.id)::int as total,
                count(dl.id) filter (where dl.download_type = 'free')::int as free,
                count(dl.id) filter (where dl.download_type = 'rewarded')::int as rewarded,
                count(dl.id) filter (where dl.download_type = 'premium')::int as premium
         from generate_series(
           (current_date - 13)::timestamp,
           current_date::timestamp,
           interval '1 day'
         ) as d
         left join downloads dl on dl.downloaded_at::date = d::date
         group by d
         order by d`,
      ),
      sql.query<{
        id: string;
        title: string;
        download_count: number;
        favorite_count: number;
        thumbnail_url: string | null;
      }>(
        `select w.id, w.title, w.download_count, w.favorite_count,
                (select a.path from wallpaper_assets a
                  where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url
         from wallpapers w
         where w.status = 'approved'
           and (w.canonical_path is null or (w.canonical_path not like '/pfp/%' and w.canonical_path not like '/banner/%'))
         order by w.download_count desc
         limit 6`,
      ),
      sql.query<{ download_type: "free" | "rewarded" | "premium"; n: number }>(
        `select download_type, count(*)::int as n
         from downloads
         where downloaded_at >= current_date - 13
         group by download_type`,
      ),
      sql.query<{ n: number; revenue: number; clicks: number }>(
        `select count(*) filter (where created_at::date = current_date)::int as n,
                coalesce(sum(revenue_micros) filter (where created_at::date = current_date), 0)::int as revenue,
                count(*) filter (where clicked and created_at::date = current_date)::int as clicks
         from ad_impressions`,
      ),
      sql.query<{ revenue: number }>(
        `select coalesce(sum(revenue_micros), 0)::int as revenue from ad_impressions`,
      ),
      sql.query<{ network: string; n: number; revenue: number }>(
        `select network, count(*)::int as n, coalesce(sum(revenue_micros), 0)::int as revenue
         from ad_impressions
         where created_at >= current_date
         group by network`,
      ),
      // Feedback and wallpaper requests nobody has handled yet. A missing
      // table (an old database) shows as none rather than breaking the page.
      sql
        .query<{ n: number }>(`select count(*)::int as n from wallpaper_requests where status = 'open'`)
        .catch(() => [{ n: 0 }]),
    ]);
    const mixMap = new Map(mix.map((r) => [r.download_type, r.n]));
    return {
      wallpapers: wp[0]?.n ?? 0,
      approved: wp[0]?.approved ?? 0,
      premium: wp[0]?.premium ?? 0,
      pending: wp[0]?.pending ?? 0,
      downloadsToday: dl[0]?.today ?? 0,
      downloadsYesterday: dl[0]?.yesterday ?? 0,
      downloadsAll: dl[0]?.all ?? 0,
      openReports: rp[0]?.n ?? 0,
      pendingSubmissions: submissions[0]?.n ?? 0,
      openRequests: requestsOpen[0]?.n ?? 0,
      users: users[0]?.n ?? 0,
      premiumSubs: sub[0]?.n ?? 0,
      favorites: fav[0]?.n ?? 0,
      series: series.map((r) => ({
        date: r.date,
        total: Number(r.total) || 0,
        free: Number(r.free) || 0,
        rewarded: Number(r.rewarded) || 0,
        premium: Number(r.premium) || 0,
      })),
      topWallpapers: top.map((r) => ({
        id: r.id,
        title: r.title,
        thumbnailUrl: thumb(r.thumbnail_url, r.id),
        downloadCount: Number(r.download_count) || 0,
        favoriteCount: Number(r.favorite_count) || 0,
      })),
      byType: (["free", "rewarded", "premium"] as const).map((type) => ({
        type,
        count: mixMap.get(type) ?? 0,
      })),
      adImpressionsToday: Number(adsToday[0]?.n) || 0,
      adRevenueTodayMicros: Number(adsToday[0]?.revenue) || 0,
      adClicksToday: Number(adsToday[0]?.clicks) || 0,
      adRevenueAllMicros: Number(adsAll[0]?.revenue) || 0,
      adByNetwork: adsNet.map((r) => ({
        network: r.network,
        impressions: Number(r.n) || 0,
        revenueMicros: Number(r.revenue) || 0,
      })),
    };
  });

export const listOpsWallpapers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      status: z.string().optional(),
      q: z.string().optional(),
      offset: z.number().int().min(0).optional(),
    }).optional(),
  )
  .handler(async ({ context, data }): Promise<{ items: OpsWallpaperRow[]; offset: number; hasMore: boolean }> => {
    await requireOps(context.userId);
    const sql = await getSql();
    const params: unknown[] = [];
    const where: string[] = [];
    if (data?.status) {
      params.push(data.status);
      where.push(`w.status = $${params.length}`);
    }
    if (data?.q?.trim()) {
      params.push(`%${data.q.trim().toLowerCase()}%`);
      where.push(`(lower(w.title) like $${params.length} or lower(c.name) like $${params.length})`);
    }
    const clause = where.length ? `where ${where.join(" and ")}` : "";
    const offset = data?.offset ?? 0;
    const pageSize = 50;
    params.push(pageSize + 1);
    const limitAt = params.length;
    params.push(offset);
    const offsetAt = params.length;
    const rows = await sql.query<{
      id: string;
      slug: string | null;
      title: string;
      category_name: string;
      access_type: "free" | "premium";
      status: string;
      thumbnail_url: string | null;
      download_count: number;
      favorite_count: number;
      device_type?: string | null;
      seo_title?: string | null;
      seo_description?: string | null;
      alt_text?: string | null;
      canonical_path?: string | null;
      robots?: string | null;
      is_pfp: boolean | number;
      is_banner: boolean | number;
    }>(
      `select w.id, w.slug, w.title, c.name as category_name, w.access_type, w.status,
              w.download_count, w.favorite_count, w.device_type,
              w.seo_title, w.seo_description, w.alt_text, w.canonical_path, w.robots,
              (w.canonical_path like '/pfp/%') as is_pfp,
              (w.canonical_path like '/banner/%') as is_banner,
              (select a.path from wallpaper_assets a
                where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url
       from wallpapers w
       join categories c on c.id = w.category_id
       ${clause}
       order by case
         when w.status = 'pending' then 0
         when w.status = 'draft' then 1
         else 2
       end, w.updated_at desc
       limit $${limitAt} offset $${offsetAt}`,
      params,
    );
    const pageRows = rows.slice(0, pageSize);
    return {
      items: pageRows.map((r) => ({
        id: r.id,
        slug: r.slug || r.id,
        title: r.title,
        categoryName: r.category_name,
        accessType: r.access_type,
        status: r.status,
        thumbnailUrl: thumb(r.thumbnail_url, r.id, r.slug),
        downloadCount: Number(r.download_count) || 0,
        favoriteCount: Number(r.favorite_count) || 0,
        deviceType: parseDeviceType(r.device_type),
        contentType:
          r.is_pfp === true || r.is_pfp === 1
            ? ("pfp" as const)
            : r.is_banner === true || r.is_banner === 1
              ? ("banner" as const)
              : ("wallpaper" as const),
        seoTitle: r.seo_title || "",
        seoDescription: r.seo_description || "",
        altText: r.alt_text || "",
        canonicalPath: r.canonical_path || "",
        robots: r.robots === "noindex" ? "noindex" : "index",
      })),
      offset: offset + pageRows.length,
      hasMore: rows.length > pageSize,
    };
  });

export const updateWallpaperOps = createServerFn({ method: "POST" })
  .middleware([authMiddleware, invalidatesPublicContent("updateWallpaperOps")])
  .validator(
    z.object({
      wallpaperId: z.string(),
      status: z.enum(["draft", "pending", "approved", "rejected", "removed"]).optional(),
      deviceType: z.enum(["phone", "tablet", "both"]).optional(),
      slug: z.string().max(80).optional(),
      seoTitle: z.string().max(70).optional(),
      seoDescription: z.string().max(180).optional(),
      altText: z.string().max(125).optional(),
      canonicalPath: z.string().max(180).optional(),
      robots: z.enum(["index", "noindex"]).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    await requireOps(context.userId);
    const sql = await getSql();
    if (data.status) {
      await sql.query(
        // A Pro one has no public files: the Pro switch brings it back.
        `update wallpapers set status = $1, updated_at = now() where id = $2 and access_type = 'free'`,
        [data.status, data.wallpaperId],
      );
      if (data.status === "approved") {
        const row = await sql.query<{ slug: string | null; title: string }>(
          `select slug, title from wallpapers where id = $1 limit 1`,
          [data.wallpaperId],
        );
        if (row[0] && !row[0].slug) {
          const slug = await uniqueWallpaperSlug(slugify(row[0].title || "wallpaper"), data.wallpaperId);
          await sql.query(`update wallpapers set slug = $1, updated_at = now() where id = $2`, [
            slug,
            data.wallpaperId,
          ]);
        }
      }
    }
    if (data.deviceType) {
      await sql.query(
        `update wallpapers set device_type = $1, updated_at = now() where id = $2`,
        [data.deviceType, data.wallpaperId],
      );
    }
    if (data.slug !== undefined) {
      const current = await sql.query<{ slug: string | null; canonical_path: string | null }>(
        `select w.slug, w.canonical_path
         from wallpapers w
         where w.id = $1
         limit 1`,
        [data.wallpaperId],
      );
      const next = await uniqueWallpaperSlug(slugify(data.slug || "wallpaper"), data.wallpaperId);
      const prev = current[0]?.slug;
      // PFPs and banners keep their own URL prefix; wallpapers live at /wallpaper/.
      const path = current[0]?.canonical_path ?? "";
      const kindBase = path.startsWith("/pfp/") ? "/pfp/" : path.startsWith("/banner/") ? "/banner/" : null;
      const base = kindBase ?? "/wallpaper/";
      if (prev && prev !== next) {
        await recordSeoRedirect(`${base}${prev}`, `${base}${next}`);
      }
      if (kindBase) {
        await sql.query(
          `update wallpapers set slug = $1, canonical_path = $2, updated_at = now() where id = $3`,
          [next, `${kindBase}${next}`, data.wallpaperId],
        );
      } else {
        await sql.query(`update wallpapers set slug = $1, updated_at = now() where id = $2`, [
          next,
          data.wallpaperId,
        ]);
      }
    }
    if (data.seoTitle !== undefined) {
      await sql.query(`update wallpapers set seo_title = $1, updated_at = now() where id = $2`, [
        data.seoTitle,
        data.wallpaperId,
      ]);
    }
    if (data.seoDescription !== undefined) {
      await sql.query(`update wallpapers set seo_description = $1, updated_at = now() where id = $2`, [
        data.seoDescription,
        data.wallpaperId,
      ]);
    }
    if (data.altText !== undefined) {
      await sql.query(`update wallpapers set alt_text = $1, updated_at = now() where id = $2`, [
        data.altText,
        data.wallpaperId,
      ]);
    }
    if (data.canonicalPath !== undefined) {
      await sql.query(`update wallpapers set canonical_path = $1, updated_at = now() where id = $2`, [
        data.canonicalPath,
        data.wallpaperId,
      ]);
    }
    if (data.robots) {
      await sql.query(`update wallpapers set robots = $1, updated_at = now() where id = $2`, [
        data.robots,
        data.wallpaperId,
      ]);
    }
    return { ok: true as const };
  });

export const listOpsFeatured = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: OpsFeaturedRow[] }> => {
    await requireOps(context.userId);
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      slot: string;
      wallpaper_id: string;
      title: string;
      thumbnail_url: string | null;
    }>(
      `select f.id, f.slot, f.wallpaper_id, w.title,
              (select a.path from wallpaper_assets a
                where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url
       from featured_wallpapers f
       join wallpapers w on w.id = f.wallpaper_id
       where f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
       order by f.slot, f.priority desc`,
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        slot: r.slot,
        wallpaperId: r.wallpaper_id,
        title: r.title,
        thumbnailUrl: thumb(r.thumbnail_url, r.wallpaper_id),
      })),
    };
  });

export const setFeaturedSlot = createServerFn({ method: "POST" })
  .middleware([authMiddleware, invalidatesPublicContent("setFeaturedSlot")])
  .validator(
    z.object({
      wallpaperId: z.string(),
      slot: z.enum(["wotd", "editors_choice"]),
    }),
  )
  .handler(async ({ context, data }) => {
    await requireOps(context.userId);
    const sql = await getSql();
    if (data.slot === "wotd") {
      await sql.query(`delete from featured_wallpapers where slot = 'wotd'`);
    } else {
      await sql.query(
        `delete from featured_wallpapers where slot = $1 and wallpaper_id = $2`,
        [data.slot, data.wallpaperId],
      );
    }
    await sql.query(
      `insert into featured_wallpapers (id, slot, wallpaper_id, starts_at, ends_at, priority)
       values ($1, $2, $3, now(), now() + interval '365 days', 10)`,
      [crypto.randomUUID(), data.slot, data.wallpaperId],
    );
    if (data.slot === "wotd") {
      const wallpapers = await sql.query<{ title: string; slug: string | null }>(
        `select title, slug from wallpapers where id = $1 limit 1`,
        [data.wallpaperId],
      );
      const wallpaper = wallpapers[0];
      if (wallpaper) {
        await notifyWallpaperOfDay({
          wallpaperId: data.wallpaperId,
          title: wallpaper.title,
          slug: wallpaper.slug || data.wallpaperId,
        }).catch((error) => console.error("[push] wallpaper of the day", error));
      }
    }
    return { ok: true as const };
  });

export const removeFeaturedSlot = createServerFn({ method: "POST" })
  .middleware([authMiddleware, invalidatesPublicContent("removeFeaturedSlot")])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ context, data }) => {
    await requireOps(context.userId);
    const sql = await getSql();
    await sql.query(`delete from featured_wallpapers where id = $1`, [data.id]);
    return { ok: true as const };
  });

export const listOpsReports = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: OpsReportRow[] }> => {
    await requireOps(context.userId);
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      wallpaper_id: string;
      slug: string | null;
      canonical_path: string | null;
      title: string;
      thumbnail_url: string | null;
      reason: string;
      status: string;
      created_at: string;
    }>(
      `select r.id, r.wallpaper_id, w.slug, w.canonical_path, w.title, r.reason, r.status, r.created_at,
              (select a.path from wallpaper_assets a
                where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url
       from reports r
       join wallpapers w on w.id = r.wallpaper_id
       order by r.created_at desc
       limit 60`,
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        wallpaperId: r.wallpaper_id,
        path: itemPath({ id: r.wallpaper_id, slug: r.slug, canonical_path: r.canonical_path }),
        title: r.title,
        thumbnailUrl: thumb(r.thumbnail_url, r.wallpaper_id),
        reason: r.reason,
        status: r.status,
        createdAt: r.created_at,
      })),
    };
  });

export const updateReportOps = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.string(), status: z.enum(["open", "resolved", "dismissed"]) }))
  .handler(async ({ context, data }) => {
    await requireOps(context.userId);
    const sql = await getSql();
    await sql.query(`update reports set status = $1 where id = $2`, [data.status, data.id]);
    return { ok: true as const };
  });

export const listOpsRequests = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: OpsRequestRow[] }> => {
    await requireOps(context.userId);
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      kind: string;
      topic: string;
      message: string;
      email: string;
      status: string;
      created_at: string;
    }>(
      `select id, kind, topic, message, email, status, created_at
       from wallpaper_requests
       order by created_at desc
       limit 200`,
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind === "feedback" ? "feedback" : "request",
        topic: r.topic,
        message: r.message,
        email: r.email,
        status: r.status,
        createdAt: r.created_at,
      })),
    };
  });

export const updateRequestOps = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.string(), status: z.enum(["open", "done", "dismissed"]) }))
  .handler(async ({ context, data }) => {
    await requireOps(context.userId);
    const sql = await getSql();
    await sql.query(`update wallpaper_requests set status = $1 where id = $2`, [data.status, data.id]);
    return { ok: true as const };
  });

export const getOpsSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<OpsSettings> => {
    await requireOps(context.userId, true);
    const sql = await getSql();
    const rows = await sql.query<{ key: string; value: unknown }>(
      `select key, value from app_settings`,
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const storedFlags = parseJson<FeatureFlags>(map.get("feature_flags"), {
      creator_marketplace_enabled: false,
      premium_enabled: false,
      notifications_enabled: false,
      recommendations_enabled: true,
      lifetime_purchase_enabled: false,
    });
    const flags: FeatureFlags = {
      ...storedFlags,
      creator_marketplace_enabled: false,
      premium_enabled: false,
      lifetime_purchase_enabled: false,
    };
    const backend = await storageBackend();
    const r2 = await r2Config();
    const seo = await readSeoSettings();
    return {
      maintenanceMode: parseJson<boolean>(map.get("maintenance_mode"), false),
      adsEnabled: parseJson<boolean>(map.get("ads_enabled"), false),
      dailyDownloadLimit: Number(parseJson<number>(map.get("daily_download_limit"), 40)),
      creatorSharePercent: Number(parseJson<number>(map.get("creator_share_percent"), 80)),
      platformSharePercent: Number(parseJson<number>(map.get("platform_share_percent"), 20)),
      featureFlags: flags,
      adsenseClient: parseJson<string>(map.get("adsense_client"), ""),
      adsenseBannerSlot: parseJson<string>(map.get("adsense_banner_slot"), ""),
      adsenseFeedSlot: parseJson<string>(map.get("adsense_feed_slot"), ""),
      adsenseAnchorSlot: parseJson<string>(map.get("adsense_anchor_slot"), ""),
      displayEcpm: Number(parseJson<number>(map.get("ads_display_ecpm"), 4.5)),
      mediation: mergeMediation(parseJson(map.get("ad_mediation"), [])),
      storageBackend: backend,
      supabaseUrl: supabaseProjectUrl(),
      supabaseProjectRef: supabaseProjectRef(),
      storageHasKey: supabaseHasKey(),
      storageBuckets: [],
      r2AccountId: r2.accountId,
      r2Bucket: r2.bucket,
      r2PublicUrl: r2.publicUrl,
      r2HasKey: await r2Configured(),
      gaId: seo.gaId,
      gscVerification: seo.gscVerification,
      ogImage: seo.ogImage,
    };
  });

export const updateOpsSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware, invalidatesPublicContent("updateOpsSettings")])
  .validator(
    z.object({
      maintenanceMode: z.boolean().optional(),
      adsEnabled: z.boolean().optional(),
      dailyDownloadLimit: z.number().int().min(1).max(500).optional(),
      featureFlags: z
        .object({
          creator_marketplace_enabled: z.boolean(),
          premium_enabled: z.boolean(),
          notifications_enabled: z.boolean(),
          recommendations_enabled: z.boolean(),
          lifetime_purchase_enabled: z.boolean(),
        })
        .optional(),
      adsenseClient: z.string().max(80).optional(),
      adsenseBannerSlot: z.string().max(40).optional(),
      adsenseFeedSlot: z.string().max(40).optional(),
      adsenseAnchorSlot: z.string().max(40).optional(),
      displayEcpm: z.number().min(0).max(200).optional(),
      mediation: z
        .array(
          z.object({
            id: z.enum(["adsense", "admob", "applovin_max", "levelplay", "meta", "house"]),
            enabled: z.boolean(),
            priority: z.number(),
            timeoutMs: z.number(),
            ecpmFloor: z.number(),
            publisherId: z.string(),
            sdkKey: z.string(),
            bannerUnit: z.string(),
            feedUnit: z.string(),
            anchorUnit: z.string(),
          }),
        )
        .optional(),
      gaId: z.string().max(40).optional(),
      gscVerification: z.string().max(120).optional(),
      ogImage: z.string().max(180).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    await requireOps(context.userId, true);
    const sql = await getSql();
    async function put(key: string, value: unknown) {
      await sql.query(
        `insert into app_settings (key, value) values ($2, $1::jsonb)
         on conflict (key) do update set value = $1::jsonb, updated_at = now()`,
        [JSON.stringify(value), key],
      );
    }
    if (data.maintenanceMode !== undefined) await put("maintenance_mode", data.maintenanceMode);
    if (data.adsEnabled !== undefined) await put("ads_enabled", data.adsEnabled);
    if (data.dailyDownloadLimit !== undefined) await put("daily_download_limit", data.dailyDownloadLimit);
    if (data.featureFlags) {
      await put("feature_flags", {
        ...data.featureFlags,
        creator_marketplace_enabled: false,
        premium_enabled: false,
        lifetime_purchase_enabled: false,
      });
    }
    if (data.adsenseClient !== undefined) await put("adsense_client", data.adsenseClient.trim());
    if (data.adsenseBannerSlot !== undefined) await put("adsense_banner_slot", data.adsenseBannerSlot.trim());
    if (data.adsenseFeedSlot !== undefined) await put("adsense_feed_slot", data.adsenseFeedSlot.trim());
    if (data.adsenseAnchorSlot !== undefined) await put("adsense_anchor_slot", data.adsenseAnchorSlot.trim());
    if (data.displayEcpm !== undefined) await put("ads_display_ecpm", data.displayEcpm);
    if (data.mediation) {
      const mediation = mergeMediation(data.mediation);
      await put("ad_mediation", mediation);
      const adsense = mediation.find((n: AdNetworkConfig) => n.id === "adsense");
      if (adsense) {
        await put("adsense_client", adsense.publisherId);
        await put("adsense_banner_slot", adsense.bannerUnit);
        await put("adsense_feed_slot", adsense.feedUnit);
        await put("adsense_anchor_slot", adsense.anchorUnit);
      }
    }
    if (data.gaId !== undefined || data.gscVerification !== undefined || data.ogImage !== undefined) {
      const current = await readSeoSettings();
      await put("seo", {
        gaId: data.gaId !== undefined ? data.gaId.trim() : current.gaId,
        gscVerification: data.gscVerification !== undefined ? data.gscVerification.trim() : current.gscVerification,
        ogImage: data.ogImage !== undefined ? data.ogImage.trim() || "/og-v2.jpg" : current.ogImage,
      });
    }
    return { ok: true as const };
  });

export const connectR2Storage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      accountId: z.string().trim().min(8).max(64),
      accessKeyId: z.string().trim().min(8).max(128),
      secretAccessKey: z.string().trim().min(8).max(128),
      bucket: z.string().trim().min(3).max(64),
      publicUrl: z.string().trim().max(200).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    await requireOps(context.userId, true);
    const publicUrl = (data.publicUrl ?? "").trim().replace(/\/$/, "");
    if (publicUrl && !/^https:\/\//i.test(publicUrl)) {
      return { ok: false as const, message: "Public URL must start with https://" };
    }
    configureR2({
      accountId: data.accountId.trim(),
      accessKeyId: data.accessKeyId.trim(),
      secretAccessKey: data.secretAccessKey.trim(),
      bucket: data.bucket.trim() || "mrwallpaper",
      publicUrl,
    });
    const ping = await pingR2();
    if (!ping.ok) {
      configureR2({
        accountId: "",
        accessKeyId: "",
        secretAccessKey: "",
        bucket: "mrwallpaper",
        publicUrl: "",
      });
      return { ok: false as const, message: ping.error ?? "Could not reach R2. Check the token and bucket name." };
    }
    const sql = await getSql();
    async function put(key: string, value: unknown) {
      await sql.query(
        `insert into app_settings (key, value) values ($2, $1::jsonb)
         on conflict (key) do update set value = $1::jsonb, updated_at = now()`,
        [JSON.stringify(value), key],
      );
    }
    await put("r2_account_id", data.accountId.trim());
    await put("r2_access_key_id", data.accessKeyId.trim());
    await put("r2_secret_access_key", data.secretAccessKey.trim());
    await put("r2_bucket", data.bucket.trim() || "mrwallpaper");
    await put("r2_public_url", publicUrl);
    return { ok: true as const };
  });

export const listOpsCategories = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: OpsCategoryRow[] }> => {
    await requireOps(context.userId, true);
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      slug: string;
      name: string;
      sort_order: number;
      is_visible: boolean | number;
      is_featured: boolean | number;
      intro?: string | null;
      seo_title?: string | null;
      seo_description?: string | null;
      alt_text?: string | null;
      canonical_path?: string | null;
      robots?: string | null;
    }>(
      `select id, slug, name, sort_order, is_visible, is_featured,
              intro, seo_title, seo_description, alt_text, canonical_path, robots
       from categories order by sort_order asc, name asc`,
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        sortOrder: Number(r.sort_order) || 0,
        isVisible: toBool(r.is_visible),
        isFeatured: toBool(r.is_featured),
        intro: r.intro || "",
        seoTitle: r.seo_title || "",
        seoDescription: r.seo_description || "",
        altText: r.alt_text || "",
        canonicalPath: r.canonical_path || "",
        robots: r.robots === "noindex" ? "noindex" : "index",
      })),
    };
  });

export const updateOpsCategory = createServerFn({ method: "POST" })
  .middleware([authMiddleware, invalidatesPublicContent("updateOpsCategory")])
  .validator(
    z.object({
      id: z.string(),
      isVisible: z.boolean().optional(),
      isFeatured: z.boolean().optional(),
      slug: z.string().max(80).optional(),
      intro: z.string().max(400).optional(),
      seoTitle: z.string().max(70).optional(),
      seoDescription: z.string().max(180).optional(),
      altText: z.string().max(125).optional(),
      canonicalPath: z.string().max(180).optional(),
      robots: z.enum(["index", "noindex"]).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    await requireOps(context.userId, true);
    const sql = await getSql();
    if (data.isVisible !== undefined) {
      await sql.query(`update categories set is_visible = $1 where id = $2`, [
        data.isVisible,
        data.id,
      ]);
    }
    if (data.isFeatured !== undefined) {
      await sql.query(`update categories set is_featured = $1 where id = $2`, [
        data.isFeatured,
        data.id,
      ]);
    }
    if (data.slug !== undefined) {
      const current = await sql.query<{ slug: string }>(`select slug from categories where id = $1 limit 1`, [data.id]);
      const next = slugify(data.slug, "category");
      const prev = current[0]?.slug;
      if (prev && prev !== next) {
        await recordSeoRedirect(`/wallpapers/${prev}`, `/wallpapers/${next}`);
        await recordSeoRedirect(`/category/${prev}`, `/wallpapers/${next}`);
      }
      await sql.query(`update categories set slug = $1 where id = $2`, [next, data.id]);
    }
    if (data.intro !== undefined) {
      await sql.query(`update categories set intro = $1 where id = $2`, [data.intro, data.id]);
    }
    if (data.seoTitle !== undefined) {
      await sql.query(`update categories set seo_title = $1 where id = $2`, [data.seoTitle, data.id]);
    }
    if (data.seoDescription !== undefined) {
      await sql.query(`update categories set seo_description = $1 where id = $2`, [data.seoDescription, data.id]);
    }
    if (data.altText !== undefined) {
      await sql.query(`update categories set alt_text = $1 where id = $2`, [data.altText, data.id]);
    }
    if (data.canonicalPath !== undefined) {
      await sql.query(`update categories set canonical_path = $1 where id = $2`, [data.canonicalPath, data.id]);
    }
    if (data.robots) {
      await sql.query(`update categories set robots = $1 where id = $2`, [data.robots, data.id]);
    }
    return { ok: true as const };
  });

export const listOpsUsers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: OpsUserRow[] }> => {
    await requireOps(context.userId, true);
    const sql = await getSql();
    const rows = await sql.query<{
      user_id: string;
      role: OpsRole;
      status: string;
      email: string | null;
      name: string | null;
      is_premium: number;
    }>(
      // From the accounts, not the profiles: a profile only exists after the first visit to
      // Profile, and someone who has just signed up must be on this list already.
      `select u.id as user_id, coalesce(p.role, 'user') as role, coalesce(p.status, 'active') as status,
              u.email, u.name,
              coalesce((
                select 1 from subscriptions s
                where s.user_id = u.id and s.status = 'active'
                  and (s.expires_at is null or s.expires_at > now())
                limit 1
              ), 0)::int as is_premium
       from "user" u
       left join profiles p on p.user_id = u.id
       order by u."createdAt" desc
       limit 500`,
    );
    const { keepRoles } = await import("./pro.server");
    await keepRoles(rows.map((r) => ({ userId: r.user_id, role: r.role, status: r.status }))).catch((error) => console.error("[pro] roles", error));
    return {
      items: rows.map((r) => ({
        userId: r.user_id,
        email: r.email,
        name: r.name,
        role: r.role,
        status: r.status,
        isPremium: r.is_premium === 1,
      })),
    };
  });

export const updateOpsUser = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      userId: z.string(),
      role: z.enum(["user", "moderator", "admin"]).optional(),
      status: z.enum(["active", "suspended"]).optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    await requireOps(context.userId, true);
    if (data.userId === context.userId && data.role && data.role !== "admin") {
      return { ok: false as const, message: "You cannot demote your own admin role." };
    }
    const sql = await getSql();
    await ensureProfileRow(data.userId);
    let after: { role: string; status: string } | undefined;
    if (data.role) {
      [after] = await sql.query<{ role: string; status: string }>(
        `update profiles set role = $1, updated_at = now() where user_id = $2 returning role, status`,
        [data.role, data.userId],
      );
      // Taking someone's moderator role away also ends access to the private mockup page;
      // the Users page says so and offers to switch it back on.
      if (data.role !== "moderator") {
        await sql
          .query(`delete from mockup_access where user_id = $1`, [data.userId])
          .catch((error) => console.error("[mockups] clear access", error));
      }
    }
    if (data.status) {
      [after] = await sql.query<{ role: string; status: string }>(
        `update profiles set status = $1, updated_at = now() where user_id = $2 returning role, status`,
        [data.status, data.userId],
      );
    }
    if (after) {
      const { keepRole } = await import("./pro.server");
      // The role itself is saved. The Users page puts Pro right the next time it opens if this fails.
      await keepRole(data.userId, after.role, after.status).catch((error) => console.error("[pro] role", error));
    }
    return { ok: true as const };
  });

export const listOpsSubmissions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ items: OpsSubmissionRow[] }> => {
    await requireOps(context.userId);
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      title: string;
      status: string;
      created_at: string;
      thumbnail_path: string;
      primary_keyword: string;
      rights_confirmed: boolean | number;
      ai_generated: boolean | number;
      category_name: string;
      submitter_name: string | null;
      submitter_email: string | null;
    }>(
      `select s.id, s.title, s.status, s.created_at::text as created_at,
              s.thumbnail_path, s.primary_keyword, s.rights_confirmed, s.ai_generated,
              c.name as category_name,
              u.name as submitter_name, u.email as submitter_email
       from wallpaper_submissions s
       join categories c on c.id = s.category_id
       left join "user" u on u.id = s.user_id
       where s.status = 'pending'
       order by s.created_at desc
       limit 80`,
    );
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        submitterName: row.submitter_name,
        submitterEmail: row.submitter_email,
        thumbnailUrl: row.thumbnail_path,
        status: row.status,
        createdAt: row.created_at,
        categoryName: row.category_name,
        primaryKeyword: row.primary_keyword || "",
        rightsConfirmed: toBool(row.rights_confirmed),
        aiGenerated: toBool(row.ai_generated),
      })),
    };
  });

export const reviewOpsSubmission = createServerFn({ method: "POST" })
  .middleware([authMiddleware, invalidatesPublicContent("reviewOpsSubmission")])
  .validator(z.object({ id: z.string(), status: z.enum(["approved", "rejected"]) }))
  .handler(async ({ context, data }) => {
    await requireOps(context.userId);
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      user_id: string;
      title: string;
      description: string;
      category_id: string;
      tags: unknown;
      alt_text: string;
      primary_keyword: string;
      device_type: string;
      width: number;
      height: number;
      file_size_bytes: number;
      format: string;
      mime: string;
      sha256: string | null;
      source_sha256: string | null;
      original_path: string;
      preview_path: string;
      thumbnail_path: string;
      preview_width: number | null;
      preview_height: number | null;
      preview_bytes: number;
      thumbnail_width: number | null;
      thumbnail_height: number | null;
      thumbnail_bytes: number;
      status: string;
      published_wallpaper_id: string | null;
      category_name: string;
      category_slug: string;
    }>(
      `select s.*, c.name as category_name, c.slug as category_slug
       from wallpaper_submissions s
       join categories c on c.id = s.category_id
       where s.id = $1
       limit 1`,
      [data.id],
    );
    const row = rows[0];
    if (!row || row.status !== "pending") return { ok: false as const };

    if (data.status === "rejected") {
      await sql.query(
        `update wallpaper_submissions
         set status = 'rejected', reviewed_at = now(), updated_at = now()
         where id = $1`,
        [data.id],
      );
      await notify(
        row.user_id,
        "Wallpaper submission reviewed",
        "This submission was not approved for the catalog.",
        "/submit",
      );
      return { ok: true as const };
    }

    const wallpaperId = "w" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const slug = await uniqueWallpaperSlug(slugify(row.title));
    const seo = buildWallpaperSeoFields({
      title: row.title,
      description: row.description,
      primaryKeyword: row.primary_keyword,
    });

    await sql.query(
      `insert into wallpapers
         (id, title, description, category_id, creator_id, access_type, status,
          width, height, file_size_bytes, format, aspect_ratio, device_type,
          sha256, source_sha256, published_at, slug, alt_text, primary_keyword,
          seo_title, seo_description, robots)
       values
         ($1, $2, $3, $4, null, 'free', 'approved',
          $5, $6, $7, $8, $9, $10, $11, $12, now(), $13, $14, $15, $16, $17, 'index')`,
      [
        wallpaperId,
        row.title,
        row.description,
        row.category_id,
        row.width,
        row.height,
        row.file_size_bytes,
        row.format,
        submissionAspectLabel(row.width, row.height),
        parseDeviceType(row.device_type),
        row.sha256,
        row.source_sha256,
        slug,
        row.alt_text || row.title,
        seo.primaryKeyword,
        seo.seoTitle,
        seo.seoDescription,
      ],
    );

    await sql.query(
      `insert into wallpaper_assets
         (id, wallpaper_id, kind, bucket, path, width, height, bytes, mime, is_public)
       values
         ($1, $2, 'thumbnail', 'public', $3, $4, $5, $6, 'image/jpeg', true),
         ($7, $2, 'preview', 'public', $8, $9, $10, $11, 'image/jpeg', true),
         ($12, $2, 'original', 'protected', $13, $14, $15, $16, $17, false)`,
      [
        `${wallpaperId}-sthumb`,
        wallpaperId,
        row.thumbnail_path,
        row.thumbnail_width || row.width,
        row.thumbnail_height || row.height,
        row.thumbnail_bytes,
        `${wallpaperId}-sprev`,
        row.preview_path,
        row.preview_width || row.width,
        row.preview_height || row.height,
        row.preview_bytes,
        `${wallpaperId}-sorig`,
        row.original_path,
        row.width,
        row.height,
        row.file_size_bytes,
        row.mime,
      ],
    );

    await attachSubmissionTags(wallpaperId, row.tags);
    await sql.query(
      `update wallpaper_submissions
       set status = 'approved', published_wallpaper_id = $2,
           reviewed_at = now(), updated_at = now()
       where id = $1`,
      [data.id, wallpaperId],
    );

    await notify(
      row.user_id,
      "Your wallpaper is live",
      `${row.title} was approved and is now free to download.`,
      `/wallpaper/${slug}`,
      wallpaperId,
    );
    await notifyTasteSubscribersForWallpaper({
      wallpaperId,
      categoryId: row.category_id,
      categoryName: row.category_name,
      categorySlug: row.category_slug,
    }).catch((error) => console.error("[push] approved community wallpaper", error));

    return { ok: true as const, wallpaperId, slug };
  });

