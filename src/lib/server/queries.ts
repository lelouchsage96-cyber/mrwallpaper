import { getSql } from "@/lib/db";
import { fromGuestCatalog, sharedCatalog } from "./guest-catalog-store";
import type { NameRow } from "@/lib/guest-catalog";
import { parseDeviceType, deviceWhere, type DeviceFilter } from "@/lib/device";
import { asCardThumb, isLiveFormat, resolveThumb, resolvePreview } from "@/lib/media";
import { wallpaperAlt } from "@/lib/seo";
import { searchGroups } from "@/lib/search-terms";
import { MIN_INDEXABLE_CATEGORY_SIZE } from "@/lib/seo-discovery";
import type { CategoryStat } from "@/lib/home-discovery";
import type {
  Category,
  WallpaperCard,
  WallpaperDetail,
} from "@/lib/types";

type CardRow = {
  id: string;
  slug?: string | null;
  title: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  access_type: "free" | "premium";
  download_count: number | string;
  favorite_count: number | string;
  is_favorite?: boolean | number;
  format?: string | null;
  device_type?: string | null;
  width?: number | string | null;
  height?: number | string | null;
  thumbnail_url?: string | null;
  alt_text?: string | null;
};

type DetailRow = CardRow & {
  description: string;
  file_size_bytes: number | string;
  creator_id: string | null;
  preview_url?: string | null;
  preview_width?: number | string | null;
  preview_height?: number | string | null;
  original_url?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  primary_keyword?: string | null;
  canonical_path?: string | null;
  robots?: string | null;
  published_at?: string | Date | null;
};

function isoDate(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const CARD_SELECT = `
  w.id, w.slug, w.title, w.category_id, w.alt_text,
  c.name as category_name, c.slug as category_slug,
  w.access_type, w.download_count, w.favorite_count, w.format,
  w.device_type, w.width, w.height,
  (select a.path from wallpaper_assets a
     where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url
`;

const STILL_ONLY = `(w.format is null or w.format not in ('mp4', 'mov', 'webm'))`;
/**
 * Catalogue item kinds share one table and are told apart by canonical_path:
 * PFPs live at /pfp/<slug>, banners at /banner/<slug>, wallpapers have neither.
 */
export type CatalogKind = "pfp" | "banner";
const KIND_PREFIX: Record<CatalogKind, string> = { pfp: "/pfp/", banner: "/banner/" };
export function kindOnlySql(kind: CatalogKind): string {
  return `w.canonical_path like '${KIND_PREFIX[kind]}%'`;
}
/** Wallpapers only: neither a PFP nor a banner. Shared with search and Ops. */
export const WALLPAPER_ONLY_SQL = `(w.canonical_path is null or (w.canonical_path not like '/pfp/%' and w.canonical_path not like '/banner/%'))`;
const WALLPAPER_ONLY = WALLPAPER_ONLY_SQL;

async function tryRows<T>(label: string, run: () => Promise<T[]>, fallback: T[] = []): Promise<T[]> {
  try {
    return await run();
  } catch (err) {
    console.error(`[db] ${label}`, err);
    return fallback;
  }
}

function toBool(v: boolean | number | null | undefined): boolean {
  return v === true || v === 1;
}

export function mapCard(row: CardRow, _premiumOn = true): WallpaperCard {
  const width = Number(row.width) || 1080;
  const height = Number(row.height) || 1920;
  const deviceType = parseDeviceType(row.device_type);
  return {
    id: row.id,
    slug: row.slug || row.id,
    title: row.title,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    accessType: "free",
    thumbnailUrl: resolveThumb(row.id, row.thumbnail_url, row.slug),
    downloadCount: Number(row.download_count) || 0,
    favoriteCount: Number(row.favorite_count) || 0,
    isFavorite: toBool(row.is_favorite),
    isLive: false,
    deviceType,
    width,
    height,
    altText: wallpaperAlt({
      title: row.title,
      categoryName: row.category_name,
      deviceType,
      altText: row.alt_text,
    }),
  };
}

/**
 * Downloads in the trailing 30 days, per wallpaper. ~1 ms on production data
 * (941 download rows, 2026-12-01). Wallpapers with no recent downloads fall back
 * to the all-time order, so "Trending" never comes up empty on a quiet month.
 */
export const RECENT_DOWNLOADS_SQL = `(
  select wallpaper_id, count(*)::int as recent
  from downloads
  where downloaded_at > now() - interval '30 days'
  group by wallpaper_id
)`;
/** Downloads in the last 7 days, for the "This week" top list. */
export const WEEK_DOWNLOADS_SQL = `(
  select wallpaper_id, count(*)::int as recent
  from downloads
  where downloaded_at > now() - interval '7 days'
  group by wallpaper_id
)`;
/** The momentum join for an order: 30 days for trending, 7 for this week. */
export function momentumJoin(order: string | undefined): string {
  if (order === "week") return `left join ${WEEK_DOWNLOADS_SQL} rd on rd.wallpaper_id = w.id`;
  if (order === "trending") return `left join ${RECENT_DOWNLOADS_SQL} rd on rd.wallpaper_id = w.id`;
  return "";
}
const ALL_TIME_ORDER = "w.download_count desc, w.favorite_count desc, w.published_at desc";

export async function fetchCardList(
  userId: string | null,
  opts: {
    order: "trending" | "week" | "fresh" | "downloads" | "favorites" | "premium";
    limit: number;
    offset?: number;
    categoryId?: string;
    categoryIds?: string[];
    access?: "free" | "premium";
    search?: string;
    device?: DeviceFilter;
    /** Only wallpapers published before this ISO time. */
    publishedBefore?: string;
  },
): Promise<WallpaperCard[]> {
  const held = await fromGuestCatalog(userId, (catalog) => catalog.cardList(opts));
  if (held) return held.value.map((row) => mapCard(row));
  const sql = await getSql();
  const params: unknown[] = [];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  const where = [`w.status = 'approved'`, STILL_ONLY, WALLPAPER_ONLY];
  if (opts.categoryId) {
    params.push(opts.categoryId);
    where.push(`w.category_id = $${params.length}`);
  }
  if (opts.categoryIds?.length) {
    params.push(opts.categoryIds);
    where.push(`w.category_id = any($${params.length})`);
  }
  if (opts.access === "premium") where.push(`w.access_type = 'premium'`);
  if (opts.publishedBefore) {
    params.push(opts.publishedBefore);
    where.push(`w.published_at < $${params.length}`);
  }
  if (opts.search?.trim()) {
    params.push(`%${opts.search.trim().toLowerCase()}%`);
    where.push(
      `(lower(w.title) like $${params.length} or lower(c.name) like $${params.length} or exists (
          select 1 from wallpaper_tags wt join tags t on t.id = wt.tag_id
          where wt.wallpaper_id = w.id and lower(t.name) like $${params.length}
        ))`,
    );
  }
  const deviceSql = deviceWhere(opts.device ?? "phone");
  if (deviceSql) where.push(deviceSql);
  const order =
    opts.order === "fresh"
      ? "w.published_at desc nulls last, w.created_at desc"
      : opts.order === "downloads"
        ? "w.download_count desc, w.published_at desc"
        : opts.order === "favorites"
          ? "w.favorite_count desc, w.download_count desc"
          : opts.order === "premium"
            ? "w.download_count desc"
            : `coalesce(rd.recent, 0) desc, ${ALL_TIME_ORDER}`;
  const extra = opts.order === "premium" ? " and w.access_type = 'premium'" : "";
  // Trending = recent momentum. Popular (order "downloads") stays all-time.
  const recentJoin = momentumJoin(opts.order);
  params.push(opts.limit);
  const limitAt = params.length;
  params.push(opts.offset ?? 0);
  const offsetAt = params.length;
  const rows = await sql.query<CardRow>(
    `select ${CARD_SELECT}, ${fav}
     from wallpapers w
     join categories c on c.id = w.category_id
     ${recentJoin}
     where ${where.join(" and ")}${extra}
     order by ${order}
     limit $${limitAt} offset $${offsetAt}`,
    params,
  );
  const premiumOn = await premiumEnabled();
  return rows.filter((r) => !isLiveFormat(r.format)).map((r) => mapCard(r, premiumOn));
}

export async function fetchCardsByIds(ids: string[], userId: string | null): Promise<WallpaperCard[]> {
  if (!ids.length) return [];
  const held = await fromGuestCatalog(userId, (catalog) => catalog.cardsByIds(ids, "wallpaper"));
  if (held) return held.value.map((row) => mapCard(row));
  const sql = await getSql();
  const params: unknown[] = [ids];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  const rows = await sql.query<CardRow>(
    `select ${CARD_SELECT}, ${fav}
     from wallpapers w
     join categories c on c.id = w.category_id
     where w.id = any($1) and w.status = 'approved' and ${STILL_ONLY} and ${WALLPAPER_ONLY}`,
    params,
  );
  const premiumOn = await premiumEnabled();
  const mapped = rows.map((r) => mapCard(r, premiumOn));
  const byId = new Map(mapped.map((w) => [w.id, w]));
  return ids.map((id) => byId.get(id)).filter((w): w is WallpaperCard => Boolean(w));
}

/**
 * The wallpapers either side of this one in its collection, newest first (the
 * order of the collection's "Newest" sort), for previous/next on the detail
 * page. Previous is the next-newer wallpaper, next the next-older one.
 */
export async function fetchCollectionNeighbors(
  userId: string | null,
  source: { id: string; categoryId: string; deviceType: string },
): Promise<{ previous: WallpaperCard | null; next: WallpaperCard | null }> {
  const held = await fromGuestCatalog(userId, (catalog) => catalog.neighbors(source));
  if (held) {
    const card = (side: "previous" | "next") => {
      const row = held.value.find((r) => r.side === side);
      return row ? mapCard(row) : null;
    };
    return { previous: card("previous"), next: card("next") };
  }
  const sql = await getSql();
  const params: unknown[] = [source.id, source.categoryId];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  const where = [`w.status = 'approved'`, STILL_ONLY, WALLPAPER_ONLY, `w.category_id = $2`, `w.id <> $1`];
  const deviceSql = deviceWhere(source.deviceType === "tablet" ? "tablet" : "phone");
  if (deviceSql) where.push(deviceSql);
  const key = `(coalesce(w.published_at, w.created_at), w.id::text)`;
  const current = `(select coalesce(published_at, created_at), id::text from wallpapers where id = $1)`;
  const side = (direction: "previous" | "next") =>
    `(select ${CARD_SELECT}, ${fav}, '${direction}' as side
      from wallpapers w
      join categories c on c.id = w.category_id
      where ${where.join(" and ")} and ${key} ${direction === "previous" ? ">" : "<"} ${current}
      order by coalesce(w.published_at, w.created_at) ${direction === "previous" ? "asc" : "desc"},
               w.id::text ${direction === "previous" ? "asc" : "desc"}
      limit 1)`;
  const rows = await sql.query<CardRow & { side: "previous" | "next" }>(
    `${side("previous")} union all ${side("next")}`,
    params,
  );
  const premiumOn = await premiumEnabled();
  const pick = (direction: "previous" | "next") => {
    const row = rows.find((r) => r.side === direction);
    return row ? mapCard(row, premiumOn) : null;
  };
  return { previous: pick("previous"), next: pick("next") };
}

/**
 * More of the same collection, evenly spread. From the guest catalogue only: a
 * signed-in visitor's own request gets none, rather than a query to Neon.
 */
export async function fetchFollowing(
  userId: string | null,
  source: { id: string; categoryId: string; deviceType: string },
  limit: number,
): Promise<WallpaperCard[]> {
  const held = await fromGuestCatalog(userId, (catalog) => catalog.following(source, limit));
  return held ? held.value.map((row) => mapCard(row)) : [];
}

/** A detail row and its tag names, as the page's data. Wallpapers, PFPs and banners. */
function mapDetail(row: DetailRow, tags: string[], card: WallpaperCard): WallpaperDetail {
  return {
    ...card,
    description: row.description,
    previewUrl: resolvePreview(row.id, row.preview_url, row.slug),
    previewWidth: Number(row.preview_width) || Number(row.width),
    previewHeight: Number(row.preview_height) || Number(row.height),
    width: Number(row.width),
    height: Number(row.height),
    fileSizeBytes: Number(row.file_size_bytes) || 0,
    format: row.format || "jpg",
    tags,
    videoUrl: null,
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    primaryKeyword: row.primary_keyword ?? null,
    canonicalPath: row.canonical_path ?? null,
    robots: row.robots === "noindex" ? "noindex" : "index",
    publishedAt: isoDate(row.published_at),
  };
}

export async function fetchDetail(id: string, userId: string | null): Promise<WallpaperDetail | null> {
  const held = await fromGuestCatalog(userId, (catalog) => catalog.detail(id, "wallpaper"));
  if (held) return held.value && mapDetail(held.value.row, held.value.tags, mapCard(held.value.row));
  const sql = await getSql();
  const params: unknown[] = [id];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  const rows = await sql.query<DetailRow>(
    `select ${CARD_SELECT}, ${fav},
            w.description, w.width, w.height, w.file_size_bytes, w.format, w.creator_id,
            w.seo_title, w.seo_description, w.primary_keyword, w.canonical_path, w.robots, w.published_at,
            (select a.path from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_url,
            (select a.width from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_width,
            (select a.height from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_height,
            (select a.path from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'original' limit 1) as original_url
     from wallpapers w
     join categories c on c.id = w.category_id
     where w.status = 'approved' and ${STILL_ONLY} and ${WALLPAPER_ONLY} and (w.id = $1 or w.slug = $1)
     limit 1`,
    params,
  );
  const row = rows[0];
  if (!row) return null;
  if (isLiveFormat(row.format)) return null;
  const tagRows = await sql.query<{ name: string }>(
    `select t.name from wallpaper_tags wt
     join tags t on t.id = wt.tag_id
     where wt.wallpaper_id = $1`,
    [row.id],
  );
  const premiumOn = await premiumEnabled();
  return mapDetail(row, tagRows.map((t) => t.name), mapCard(row, premiumOn));
}

const SIMILARITY_STOP_WORDS = new Set([
  "wallpaper",
  "wallpapers",
  "background",
  "backgrounds",
  "phone",
  "mobile",
  "iphone",
  "android",
  "tablet",
  "desktop",
  "screen",
  "lock",
  "home",
  "image",
  "photo",
  "free",
  "download",
  "4k",
  "hd",
  "uhd",
  "with",
  "from",
  "this",
  "that",
  "your",
  "the",
  "and",
  "for",
]);

function similarityTerms(source: WallpaperDetail): string[] {
  const text = [
    source.primaryKeyword ?? "",
    source.title,
    source.altText,
    source.description,
    ...source.tags,
  ]
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ");

  return [...new Set(
    text
      .split(/\s+/)
      .map((term) => term.trim())
      .filter((term) => term.length >= 3 && !SIMILARITY_STOP_WORDS.has(term)),
  )].slice(0, 12);
}

export async function fetchSimilarCards(
  userId: string | null,
  source: WallpaperDetail,
  limit = 8,
): Promise<WallpaperCard[]> {
  const sql = await getSql();
  const normalizedTags = [...new Set(source.tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 16);
  const patterns = similarityTerms(source).map((term) => `%${term}%`);
  const primaryKeyword = source.primaryKeyword?.trim().toLowerCase() ?? "";

  const params: unknown[] = [source.id, source.categoryId, normalizedTags, patterns, primaryKeyword];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }

  // Pull a wider candidate pool, rank it by metadata overlap, then only use
  // same-category cards as fallback. This intentionally avoids global trending
  // fill-ins, which can make "More like this" feel unrelated.
  params.push(Math.max(limit * 5, 24));
  const poolLimitAt = params.length;
  const deviceSql = deviceWhere(source.deviceType === "tablet" ? "tablet" : "phone");

  type SimilarRow = CardRow & {
    same_category: boolean | number;
    shared_tags: number | string;
    text_hits: number | string;
    keyword_match: number | string;
    similarity_score: number | string;
  };

  // Narrow to wallpapers that can actually score, then do the text work only
  // over those. The previous shape aggregated every tag in the catalog
  // (`tag_text as materialized`) and evaluated up to 12 LIKE patterns against
  // every approved wallpaper on every detail view — around 187 ms a call, and
  // 84% of all recorded query time on the site.
  //
  // Trade-off: a wallpaper in a different category that shares no tag can no
  // longer qualify on title text alone. Tag overlap is the
  // dominant signal (wallpapers carry ~13 tags each), so results barely move.
  const held = await fromGuestCatalog(userId, (catalog) =>
    catalog.similar({
      id: source.id,
      categoryId: source.categoryId,
      tags: normalizedTags,
      patterns,
      keyword: primaryKeyword,
      device: source.deviceType === "tablet" ? "tablet" : "phone",
      limit: Math.max(limit * 5, 24),
    }),
  );
  const rows: SimilarRow[] = held ? held.value : await sql.query<SimilarRow>(
    `with tag_matches as (
       select wt.wallpaper_id, count(*)::int as shared_tags
       from wallpaper_tags wt
       join tags t on t.id = wt.tag_id
       where lower(t.name) = any($3::text[])
       group by wt.wallpaper_id
     ),
     candidates as (
       select w.id
       from wallpapers w
       where w.status = 'approved'
         and ${STILL_ONLY}
         and ${WALLPAPER_ONLY}
         and w.id <> $1
         and ${deviceSql}
         and (
           w.category_id = $2
           or exists (select 1 from tag_matches tm where tm.wallpaper_id = w.id)
           or ($5 <> '' and lower(coalesce(w.primary_keyword, '')) = $5)
         )
     ),
     candidate_tags as (
       select wt.wallpaper_id, array_agg(lower(t.name)) as names
       from wallpaper_tags wt
       join tags t on t.id = wt.tag_id
       where wt.wallpaper_id in (select id from candidates)
       group by wt.wallpaper_id
     ),
     similarity_base as (
       select ${CARD_SELECT}, ${fav},
              (w.category_id = $2) as same_category,
              coalesce(tm.shared_tags, 0)::int as shared_tags,
              (
                select count(*)::int
                from unnest($4::text[]) as p(pattern)
                where lower(
                  coalesce(w.title, '') || ' ' ||
                  coalesce(w.description, '') || ' ' ||
                  coalesce(w.primary_keyword, '')
                ) like p.pattern
                   or exists (
                     select 1 from unnest(coalesce(tx.names, array[]::text[])) as tn(name)
                     where tn.name like p.pattern
                   )
              ) as text_hits,
              case
                when $5 <> '' and lower(coalesce(w.primary_keyword, '')) = $5 then 1
                else 0
              end as keyword_match
       from candidates ca
       join wallpapers w on w.id = ca.id
       join categories c on c.id = w.category_id
       left join tag_matches tm on tm.wallpaper_id = w.id
       left join candidate_tags tx on tx.wallpaper_id = w.id
     ),
     scored as (
       select similarity_base.*,
              (
                case when same_category then 35 else 0 end
                + least(shared_tags, 3) * 28
                + least(text_hits, 4) * 9
                + keyword_match * 22
              )::int as similarity_score
       from similarity_base
     )
     select *
     from scored
     order by similarity_score desc,
              shared_tags desc,
              text_hits desc,
              download_count desc,
              favorite_count desc
     limit $${poolLimitAt}`,
    params,
  );

  const premiumOn = await premiumEnabled();
  const strong: SimilarRow[] = [];
  const sameCategoryFallback: SimilarRow[] = [];

  for (const row of rows) {
    const sameCategory = toBool(row.same_category);
    const sharedTags = Number(row.shared_tags) || 0;
    const textHits = Number(row.text_hits) || 0;
    const keywordMatch = Number(row.keyword_match) || 0;

    const hasStrongSignal =
      sharedTags > 0 ||
      keywordMatch > 0 ||
      (sameCategory && textHits > 0) ||
      textHits >= 2;

    if (hasStrongSignal) strong.push(row);
    else if (sameCategory) sameCategoryFallback.push(row);
  }

  return [...strong, ...sameCategoryFallback]
    .slice(0, limit)
    .map((row) => mapCard(row, premiumOn));
}

type PfpListOptions = {
  order?: "trending" | "week" | "fresh" | "downloads" | "favorites";
  limit: number;
  offset?: number;
  categoryId?: string;
  search?: string;
  kind?: CatalogKind;
};

/**
 * PFP and banner lists, optionally searched. A search is split into words,
 * each widened with the same synonyms and plural/singular forms as wallpaper
 * search, and matched against title, theme, tags, keyword, alt text and
 * description. Every word has to match (all but one from three words up).
 * With the default order the best matches come first. `relaxed` says that no
 * row matched every word: the caller may then try a spelling correction.
 */
export async function searchPfpCards(
  userId: string | null,
  opts: PfpListOptions,
): Promise<{ items: WallpaperCard[]; relaxed: boolean }> {
  const kind = opts.kind ?? "pfp";
  const held = await fromGuestCatalog(userId, (catalog) => catalog.searchKind({ ...opts, kind }));
  if (held) {
    const wanted = searchGroups(opts.search ?? "");
    const relaxed =
      Boolean(wanted.phrase) && held.value.length > 0 &&
      !held.value.some((row) => row.matched_groups >= wanted.groups.length);
    return { items: held.value.map((row) => mapPfpCard(row, true, kind)), relaxed };
  }
  const sql = await getSql();
  const params: unknown[] = [];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  const where = [`w.status = 'approved'`, STILL_ONLY, kindOnlySql(kind)];
  if (opts.categoryId) {
    params.push(opts.categoryId);
    where.push(`w.category_id = $${params.length}`);
  }

  const { phrase, groups } = searchGroups(opts.search ?? "");
  let relevance = "0";
  let matchedGroups = "0";
  if (phrase && groups.length > 0) {
    const tagNames = `coalesce((
      select array_agg(lower(t.name)) from wallpaper_tags wt join tags t on t.id = wt.tag_id
      where wt.wallpaper_id = w.id
    ), array[]::text[])`;
    const matches: string[] = [];
    const scores: string[] = [];
    for (const group of groups) {
      params.push(group.map((term) => `%${term}%`));
      const at = params.length;
      const inTitle = `lower(w.title) like any($${at}::text[])`;
      const inTheme = `(lower(c.name) like any($${at}::text[]) or replace(lower(c.slug), '-', ' ') like any($${at}::text[]))`;
      const inTags = `exists (select 1 from unnest(${tagNames}) as tn(name) where tn.name like any($${at}::text[]))`;
      const inText = `(lower(coalesce(w.primary_keyword, '')) like any($${at}::text[])
        or lower(coalesce(w.alt_text, '')) like any($${at}::text[])
        or lower(coalesce(w.description, '')) like any($${at}::text[]))`;
      matches.push(`(case when ${inTitle} or ${inTheme} or ${inTags} or ${inText} then 1 else 0 end)`);
      scores.push(`(case when ${inTitle} then 18 else 0 end
        + case when ${inTheme} then 12 else 0 end
        + case when ${inTags} then 10 else 0 end
        + case when ${inText} then 4 else 0 end)`);
    }
    params.push(phrase);
    const exactAt = params.length;
    params.push(`%${phrase}%`);
    const containsAt = params.length;
    matchedGroups = matches.join(" + ");
    const minimum = groups.length <= 2 ? groups.length : groups.length - 1;
    where.push(`(${matchedGroups}) >= ${minimum}`);
    relevance = `(case when lower(w.title) = $${exactAt} then 150 else 0 end
      + case when lower(w.title) like $${containsAt} then 60 else 0 end
      + case when lower(c.name) = $${exactAt} then 90 else 0 end
      + ${scores.join(" + ")})`;
  }

  const order =
    opts.order === "fresh"
      ? "w.published_at desc nulls last, w.created_at desc"
      : opts.order === "downloads"
        ? "w.download_count desc, w.published_at desc"
        : opts.order === "favorites"
          ? "w.favorite_count desc, w.download_count desc, w.published_at desc"
          : `${phrase ? "relevance desc, " : ""}coalesce(rd.recent, 0) desc, ${ALL_TIME_ORDER}`;
  const recentJoin = momentumJoin(opts.order ?? "trending");
  params.push(opts.limit);
  const limitAt = params.length;
  params.push(opts.offset ?? 0);
  const offsetAt = params.length;
  const rows = await sql.query<CardRow & { matched_groups: number | string }>(
    // "relevance" in the order is the output column (a bare name), the rest
    // are table columns; Postgres allows mixing the two.
    `select ${CARD_SELECT}, ${fav}, ${relevance} as relevance, ${matchedGroups} as matched_groups
     from wallpapers w
     join categories c on c.id = w.category_id
     ${recentJoin}
     where ${where.join(" and ")}
     order by ${order}
     limit $${limitAt} offset $${offsetAt}`,
    params,
  );
  const premiumOn = await premiumEnabled();
  const relaxed = Boolean(phrase) && rows.length > 0 && !rows.some((row) => Number(row.matched_groups) >= groups.length);
  return { items: rows.map((row) => mapPfpCard(row, premiumOn, kind)), relaxed };
}

function mapPfpCard(row: CardRow, premiumOn = true, kind: CatalogKind = "pfp"): WallpaperCard {
  const card = mapCard(row, premiumOn);
  const customAlt = row.alt_text?.trim();
  const noun = kind === "banner" ? "TikTok profile banner" : "profile picture";
  return {
    ...card,
    altText: customAlt || `${row.title} ${noun} in ${row.category_name}`,
  };
}

export async function fetchPfpCardsByIds(
  ids: string[],
  userId: string | null,
  kind: CatalogKind = "pfp",
): Promise<WallpaperCard[]> {
  if (!ids.length) return [];
  const held = await fromGuestCatalog(userId, (catalog) => catalog.cardsByIds(ids, kind));
  if (held) return held.value.map((row) => mapPfpCard(row, true, kind));
  const sql = await getSql();
  const params: unknown[] = [ids];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  const rows = await sql.query<CardRow>(
    `select ${CARD_SELECT}, ${fav}
     from wallpapers w
     join categories c on c.id = w.category_id
     where w.id = any($1) and w.status = 'approved' and ${STILL_ONLY} and ${kindOnlySql(kind)}`,
    params,
  );
  const premiumOn = await premiumEnabled();
  const mapped = rows.map((row) => mapPfpCard(row, premiumOn, kind));
  const byId = new Map(mapped.map((item) => [item.id, item]));
  return ids.map((id) => byId.get(id)).filter((item): item is WallpaperCard => Boolean(item));
}

export async function fetchPfpDetail(
  id: string,
  userId: string | null,
  kind: CatalogKind = "pfp",
): Promise<WallpaperDetail | null> {
  const held = await fromGuestCatalog(userId, (catalog) => catalog.detail(id, kind));
  if (held) return held.value && mapDetail(held.value.row, held.value.tags, mapPfpCard(held.value.row, true, kind));
  const sql = await getSql();
  const params: unknown[] = [id];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  const rows = await sql.query<DetailRow>(
    `select ${CARD_SELECT}, ${fav},
            w.description, w.width, w.height, w.file_size_bytes, w.format, w.creator_id,
            w.seo_title, w.seo_description, w.primary_keyword, w.canonical_path, w.robots, w.published_at,
            (select a.path from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_url,
            (select a.width from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_width,
            (select a.height from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_height,
            (select a.path from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'original' limit 1) as original_url
     from wallpapers w
     join categories c on c.id = w.category_id
     where w.status = 'approved' and ${STILL_ONLY} and ${kindOnlySql(kind)}
       and (w.id = $1 or w.slug = $1)
     limit 1`,
    params,
  );
  const row = rows[0];
  if (!row) return null;
  const tagRows = await sql.query<{ name: string }>(
    `select t.name from wallpaper_tags wt
     join tags t on t.id = wt.tag_id
     where wt.wallpaper_id = $1`,
    [row.id],
  );
  const premiumOn = await premiumEnabled();
  return mapDetail(row, tagRows.map((tag) => tag.name), mapPfpCard(row, premiumOn, kind));
}

export async function fetchSimilarPfpCards(
  userId: string | null,
  source: WallpaperDetail,
  limit = 8,
  kind: CatalogKind = "pfp",
): Promise<WallpaperCard[]> {
  const held = await fromGuestCatalog(userId, (catalog) => catalog.sameKind(source, kind, limit));
  if (held) return held.value.map((row) => mapPfpCard(row, true, kind));
  const sql = await getSql();
  const params: unknown[] = [source.id, source.categoryId];
  let fav = "false as is_favorite";
  if (userId) {
    params.push(userId);
    fav = `exists(select 1 from favorites f where f.wallpaper_id = w.id and f.user_id = $${params.length}) as is_favorite`;
  }
  params.push(limit);
  const limitAt = params.length;
  const rows = await sql.query<CardRow>(
    `select ${CARD_SELECT}, ${fav}
     from wallpapers w
     join categories c on c.id = w.category_id
     where w.status = 'approved' and ${STILL_ONLY} and ${kindOnlySql(kind)}
       and w.id <> $1
     order by case when w.category_id = $2 then 0 else 1 end,
              w.download_count desc, w.favorite_count desc, w.published_at desc
     limit $${limitAt}`,
    params,
  );
  const premiumOn = await premiumEnabled();
  return rows.map((row) => mapPfpCard(row, premiumOn, kind));
}

/**
 * Profile pictures or banners that match a wallpaper, for "Complete the look".
 * Only items that share a tag with it or sit in its category qualify, ranked
 * by shared tags first, so the strip stays empty rather than unrelated.
 */
export async function fetchMatchingKindCards(
  source: WallpaperDetail,
  kind: CatalogKind,
  limit = 4,
): Promise<WallpaperCard[]> {
  const sql = await getSql();
  const tags = [...new Set(source.tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 16);
  const held = await fromGuestCatalog(null, (catalog) =>
    catalog.matchingKind({ id: source.id, categoryId: source.categoryId, tags }, kind, limit),
  );
  if (held) return held.value.map((row) => mapPfpCard(row, true, kind));
  const rows = await sql.query<CardRow & { shared_tags: number | string }>(
    `with tag_matches as (
       select wt.wallpaper_id, count(*)::int as shared_tags
       from wallpaper_tags wt
       join tags t on t.id = wt.tag_id
       where lower(t.name) = any($2::text[])
       group by wt.wallpaper_id
     )
     select ${CARD_SELECT}, false as is_favorite, coalesce(tm.shared_tags, 0)::int as shared_tags
     from wallpapers w
     join categories c on c.id = w.category_id
     left join tag_matches tm on tm.wallpaper_id = w.id
     where w.status = 'approved' and ${STILL_ONLY} and ${kindOnlySql(kind)}
       and w.id <> $1
       and (tm.shared_tags is not null or w.category_id = $3)
     order by coalesce(tm.shared_tags, 0) desc,
              case when w.category_id = $3 then 0 else 1 end,
              w.download_count desc, w.published_at desc
     limit $4`,
    [source.id, tags, source.categoryId, limit],
  );
  const premiumOn = await premiumEnabled();
  return rows.map((row) => mapPfpCard(row, premiumOn, kind));
}

/**
 * Matching items first (shared tags, then same category), topped up with the
 * kind's most downloaded items so every page links to at least `limit`.
 */
export async function fetchMatchingKindCardsFilled(
  source: WallpaperDetail,
  kind: CatalogKind,
  limit = 4,
): Promise<WallpaperCard[]> {
  const matches = await fetchMatchingKindCards(source, kind, limit);
  if (matches.length >= limit) return matches;
  const extra = await fetchSimilarPfpCards(null, source, limit + matches.length, kind);
  const seen = new Set(matches.map((card) => card.id));
  const filled = [...matches];
  for (const card of extra) {
    if (filled.length >= limit) break;
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    filled.push(card);
  }
  return filled;
}

export async function fetchCategories(): Promise<Category[]> {
  const sql = await getSql();
  type CatRow = {
    id: string;
    slug: string;
    name: string;
    description: string;
    cover_url: string | null;
    sort_order?: number;
    is_featured?: boolean | number;
    intro?: string | null;
    seo_title?: string | null;
    seo_description?: string | null;
    canonical_path?: string | null;
    robots?: string | null;
  };
  const map = (r: CatRow): Category => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    coverUrl: asCardThumb(r.cover_url),
    sortOrder: Number(r.sort_order) || 0,
    isFeatured: r.is_featured === true || r.is_featured === 1,
    intro: r.intro || r.description,
    seoTitle: r.seo_title ?? null,
    seoDescription: r.seo_description ?? null,
    canonicalPath: r.canonical_path ?? null,
    robots: r.robots === "noindex" ? "noindex" : "index",
  });
  const held = await fromGuestCatalog(null, (catalog) => catalog.categories());
  if (held) return held.value.map(map);
  // An empty result is an answer, not a failure: only fall back to the reduced
  // column set when the first query actually throws (a column this deployment
  // has not migrated yet). The old shape ran both queries every time.
  try {
    const full = await sql.query<CatRow>(
      `select id, slug, name, description,
              coalesce(cover_url, (
                select a.path
                from wallpapers w
                join wallpaper_assets a on a.wallpaper_id = w.id and a.kind = 'thumbnail'
                where w.category_id = categories.id and w.status = 'approved'
                  and ${STILL_ONLY} and ${WALLPAPER_ONLY}
                order by w.download_count desc, w.published_at desc nulls last
                limit 1
              )) as cover_url,
              sort_order, is_featured,
              intro, seo_title, seo_description, canonical_path, robots
       from categories where is_visible = true order by sort_order asc, name asc`,
    );
    return full.map(map);
  } catch (err) {
    console.error("[db] categories", err);
  }
  return (
    await tryRows<CatRow>("categories.basic", () =>
      sql.query<CatRow>(
        `select id, slug, name, description,
                coalesce(cover_url, (
                  select a.path
                  from wallpapers w
                  join wallpaper_assets a on a.wallpaper_id = w.id and a.kind = 'thumbnail'
                  where w.category_id = categories.id and w.status = 'approved' and ${STILL_ONLY} and ${WALLPAPER_ONLY}
                  order by w.download_count desc, w.published_at desc nulls last
                  limit 1
                )) as cover_url,
                sort_order, is_featured
         from categories where is_visible = true order by sort_order asc, name asc`,
      ),
    )
  ).map(map);
}

export async function fetchPfpCategories(kind: CatalogKind = "pfp"): Promise<Category[]> {
  const sql = await getSql();
  const base = await fetchCategories();
  const only = kindOnlySql(kind);
  const held = await fromGuestCatalog(null, (catalog) => catalog.kindCovers(kind));
  const rows = held?.value ?? await sql.query<{ id: string; cover_url: string | null }>(
    `select c.id,
            (select a.path
             from wallpapers w
             join wallpaper_assets a on a.wallpaper_id = w.id and a.kind = 'thumbnail'
             where w.category_id = c.id and w.status = 'approved' and ${STILL_ONLY}
               and ${only}
             order by w.download_count desc, w.published_at desc nulls last
             limit 1) as cover_url
     from categories c
     where c.is_visible = true
       and exists (
         select 1
         from wallpapers w
         where w.category_id = c.id and w.status = 'approved' and ${STILL_ONLY}
           and ${only}
       )`,
  );
  const covers = new Map(rows.map((row) => [row.id, row.cover_url]));
  return base
    .filter((category) => covers.has(category.id))
    .map((category) => ({
      ...category,
      coverUrl: asCardThumb(covers.get(category.id) || category.coverUrl),
    }));
}

/**
 * Size and 30-day download momentum per category, for the homepage's "Popular
 * categories". One grouped scan over approved still wallpapers; the downloads
 * subquery is the same one Trending already uses.
 */
export async function fetchCategoryStats(): Promise<CategoryStat[]> {
  const sql = await getSql();
  const held = await fromGuestCatalog(null, (catalog) => catalog.categoryStats());
  const rows = held?.value ?? await sql.query<{ category_id: string; wallpaper_count: number | string; recent_downloads: number | string }>(
    `select w.category_id,
            count(*)::int as wallpaper_count,
            coalesce(sum(rd.recent), 0)::int as recent_downloads
     from wallpapers w
     left join ${RECENT_DOWNLOADS_SQL} rd on rd.wallpaper_id = w.id
     where w.status = 'approved' and ${STILL_ONLY} and ${WALLPAPER_ONLY}
     group by w.category_id`,
  );
  return rows.map((row) => ({
    categoryId: row.category_id,
    wallpaperCount: Number(row.wallpaper_count) || 0,
    recentDownloads: Number(row.recent_downloads) || 0,
  }));
}

export async function fetchFeaturedIds(slot: string): Promise<string[]> {
  const held = await fromGuestCatalog(null, (catalog) => catalog.featured(slot));
  if (held) return held.value;
  const sql = await getSql();
  const rows = await sql.query<{ wallpaper_id: string }>(
    `select wallpaper_id from featured_wallpapers
     where slot = $1
     order by priority desc, starts_at desc`,
    [slot],
  );
  return rows.map((r) => r.wallpaper_id);
}

export async function featureFlags(): Promise<{
  creator_marketplace_enabled: boolean;
  premium_enabled: boolean;
}> {
  const sql = await getSql();
  const raw = (
    await sql.query<{ value: unknown }>(`select value from app_settings where key = 'feature_flags' limit 1`)
  )[0]?.value;
  let flags: { creator_marketplace_enabled?: boolean; premium_enabled?: boolean } = {};
  if (typeof raw === "string") {
    try {
      flags = JSON.parse(raw) as typeof flags;
    } catch {
      flags = {};
    }
  } else if (raw && typeof raw === "object") {
    flags = raw as typeof flags;
  }
  return {
    creator_marketplace_enabled: flags.creator_marketplace_enabled === true,
    premium_enabled: flags.premium_enabled === true,
  };
}

export async function marketplaceEnabled(): Promise<boolean> {
  return false;
}

export async function premiumEnabled(): Promise<boolean> {
  return false;
}

export async function lookupWallpaperRef(key: string) {
  const held = await fromGuestCatalog(null, (catalog) => catalog.ref(key, "wallpaper"));
  if (held) return held.value;
  const sql = await getSql();
  const rows = await sql.query<{ id: string; slug: string | null; status: string }>(
    `select w.id, w.slug, w.status
     from wallpapers w
     where (w.id = $1 or w.slug = $1) and ${WALLPAPER_ONLY}
     limit 1`,
    [key],
  );
  return rows[0] ?? null;
}

export async function lookupPfpRef(key: string, kind: CatalogKind = "pfp") {
  const held = await fromGuestCatalog(null, (catalog) => catalog.ref(key, kind));
  if (held) return held.value;
  const sql = await getSql();
  const rows = await sql.query<{ id: string; slug: string | null; status: string }>(
    `select w.id, w.slug, w.status
     from wallpapers w
     where (w.id = $1 or w.slug = $1) and ${kindOnlySql(kind)}
     limit 1`,
    [key],
  );
  return rows[0] ?? null;
}

export async function fetchSeoRedirect(fromPath: string) {
  const held = await fromGuestCatalog(null, (catalog) => catalog.redirect(fromPath));
  if (held) return held.value;
  const sql = await getSql();
  try {
    const rows = await sql.query<{ to_path: string; status: number }>(
      `select to_path, status from seo_redirects where from_path = $1 limit 1`,
      [fromPath],
    );
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function uniqueWallpaperSlug(base: string, excludeId?: string): Promise<string> {
  const sql = await getSql();
  let slug = base || "wallpaper";
  for (let i = 0; i < 12; i += 1) {
    const candidate = i === 0 ? slug : `${slug}-${i + 1}`;
    const rows = await sql.query<{ id: string }>(
      excludeId
        ? `select id from wallpapers where slug = $1 and id <> $2 limit 1`
        : `select id from wallpapers where slug = $1 limit 1`,
      excludeId ? [candidate, excludeId] : [candidate],
    );
    if (rows[0]) continue;
    // A slug that an old page still redirects from would make the new page
    // redirect away (aliases are checked before the live lookup), so Google
    // would see "Page with redirect" for a URL listed in the sitemap.
    // The item's own previous slug is fine: recordSeoRedirect clears it.
    const aliases = await tryRows<{ to_path: string }>("slug.alias", () =>
      sql.query<{ to_path: string }>(
        `select to_path from seo_redirects
          where from_path in ($1, $2, $3) limit 1`,
        [`/wallpaper/${candidate}`, `/pfp/${candidate}`, `/banner/${candidate}`],
      ),
    );
    if (!aliases[0]) return candidate;
    if (excludeId) {
      const own = await sql.query<{ id: string }>(
        `select id from wallpapers where id = $1 and (
           $2 like '%/' || slug or $2 like '%/' || id) limit 1`,
        [excludeId, aliases[0].to_path],
      );
      if (own[0]) return candidate;
    }
  }
  return `${slug}-${crypto.randomUUID().slice(0, 6)}`;
}

export async function recordSeoRedirect(fromPath: string, toPath: string) {
  if (!fromPath || !toPath || fromPath === toPath) return;
  const sql = await getSql();
  // The new path is live now, so it must not redirect anywhere (renaming
  // A -> B -> A would otherwise loop), and older aliases should point
  // straight at it instead of chaining through fromPath.
  await sql.query(`delete from seo_redirects where from_path = $1`, [toPath]);
  await sql.query(`update seo_redirects set to_path = $2 where to_path = $1`, [fromPath, toPath]);
  await sql.query(
    `insert into seo_redirects (from_path, to_path, status) values ($1, $2, 301)
     on conflict (from_path) do update set to_path = excluded.to_path, status = 301`,
    [fromPath, toPath],
  );
}

export async function fetchSitemapEntries(): Promise<{
  wallpapers: { slug: string; updated: string; image: string; title: string }[];
  categories: { slug: string }[];
}> {
  const sql = await getSql();
  type PlateRow = {
    slug: string | null;
    id: string;
    updated_at: string;
    title: string;
    preview_url: string | null;
  };
  const wallpaperSql = `select w.id, w.slug, w.title, w.updated_at,
            (select a.path from wallpaper_assets a
              where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_url
     from wallpapers w
     where w.status = 'approved'
       and (w.format is null or w.format not in ('mp4', 'mov', 'webm'))
       and ${WALLPAPER_ONLY}
     order by w.updated_at desc
     limit 5000`;
  const held = await fromGuestCatalog(null, (catalog) => ({
    plates: catalog.sitemapRows("wallpaper"),
    categories: catalog.sitemapCategories(MIN_INDEXABLE_CATEGORY_SIZE),
  }));
  const wallpapers: PlateRow[] = held ? held.value.plates : await tryRows<PlateRow>("sitemap.wallpapers", () =>
    sql.query<PlateRow>(
      `select w.id, w.slug, w.title, w.updated_at,
              (select a.path from wallpaper_assets a
                where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_url
       from wallpapers w
       where w.status = 'approved' and (w.robots is null or w.robots = 'index')
         and (w.format is null or w.format not in ('mp4', 'mov', 'webm'))
         and ${WALLPAPER_ONLY}
       order by w.updated_at desc
       limit 5000`,
    ),
  );
  const plates =
    wallpapers.length > 0
      ? wallpapers
      : await tryRows<PlateRow>("sitemap.wallpapers.basic", () => sql.query<PlateRow>(wallpaperSql));
  const categories = held ? held.value.categories : await tryRows<{ slug: string }>("sitemap.categories", () =>
    sql.query<{ slug: string }>(
      // Thin categories render "noindex, follow" (see seo-discovery.ts), so
      // listing them here would send Search Console contradictory signals.
      `select c.slug from categories c
       where c.is_visible = true and (c.robots is null or c.robots = 'index')
         and (select count(*) from wallpapers w
              where w.category_id = c.id and w.status = 'approved'
                and ${STILL_ONLY} and ${WALLPAPER_ONLY}) >= $1`,
      [MIN_INDEXABLE_CATEGORY_SIZE],
    ),
  );
  return {
    wallpapers: plates.map((w) => ({
      slug: w.slug || w.id,
      updated: w.updated_at,
      // The full preview the page itself shows (og:image, ImageObject), not
      // the ~360px grid thumbnail: image search should index the real plate.
      image: resolvePreview(w.id, w.preview_url, w.slug),
      title: w.title,
    })),
    // No fallback to every visible category: thin ones are noindex, and a
    // failed query should leave them out rather than list them.
    categories,
  };
}

/**
 * Every design's name, for the A to Z pages (/browse). Answered from the guest
 * catalogue whoever asks, because it is the same list for every visitor; Neon
 * is only asked when there is no copy at all.
 */
export async function fetchNameRows(): Promise<NameRow[]> {
  const catalog = await sharedCatalog();
  if (catalog) return catalog.nameRows();
  const sql = await getSql();
  return sql.query<NameRow>(
    `select w.id, w.slug, w.title,
            case when w.canonical_path like '/pfp/%' then 'pfp'
                 when w.canonical_path like '/banner/%' then 'banner'
                 else 'wallpaper' end as kind,
            c.slug as category_slug, c.name as category_name, c.sort_order as category_order
     from wallpapers w join categories c on c.id = w.category_id
     where w.status = 'approved' and c.is_visible = true
       and (w.robots is null or w.robots = 'index') and ${STILL_ONLY}`,
  );
}

export async function fetchPfpSitemapEntries(kind: CatalogKind = "pfp"): Promise<{
  pfps: { slug: string; updated: string; image: string; title: string }[];
  categories: { slug: string }[];
}> {
  const sql = await getSql();
  type Row = {
    id: string;
    slug: string | null;
    updated_at: string;
    title: string;
    preview_url: string | null;
    category_slug: string | null;
  };
  const held = await fromGuestCatalog(null, (catalog) => catalog.sitemapRows(kind));
  const rows: Row[] = held?.value ?? await sql.query<Row>(
    `select w.id, w.slug, w.title, w.updated_at,
            (select c.slug from categories c where c.id = w.category_id) as category_slug,
            (select a.path from wallpaper_assets a
             where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as preview_url
     from wallpapers w
     where w.status = 'approved'
       and (w.robots is null or w.robots = 'index')
       and ${STILL_ONLY}
       and ${kindOnlySql(kind)}
     order by w.updated_at desc
     limit 5000`,
  );
  const categories = await fetchPfpCategories(kind);
  // Count PFPs per category from the rows already loaded: thin categories
  // render "noindex, follow" (seo-discovery.ts) and stay out of the sitemap.
  const pfpCountByCategory = new Map<string, number>();
  for (const row of rows) {
    if (!row.category_slug) continue;
    pfpCountByCategory.set(row.category_slug, (pfpCountByCategory.get(row.category_slug) ?? 0) + 1);
  }
  return {
    pfps: rows.map((row) => ({
      slug: row.slug || row.id,
      updated: row.updated_at,
      image: resolvePreview(row.id, row.preview_url, row.slug),
      title: row.title,
    })),
    categories: categories
      .filter((category) => category.robots !== "noindex")
      .filter((category) => (pfpCountByCategory.get(category.slug) ?? 0) >= MIN_INDEXABLE_CATEGORY_SIZE)
      .map((category) => ({ slug: category.slug })),
  };
}

export async function readSeoSettings(): Promise<{ gaId: string; gscVerification: string; ogImage: string }> {
  const sql = await getSql();
  const fallback = { gaId: "", gscVerification: "", ogImage: "/og-v2.jpg" };
  try {
    const raw = (await sql.query<{ value: unknown }>(`select value from app_settings where key = 'seo' limit 1`))[0]
      ?.value;
    if (!raw) return fallback;
    if (typeof raw === "string") return { ...fallback, ...(JSON.parse(raw) as typeof fallback) };
    if (typeof raw === "object") return { ...fallback, ...(raw as typeof fallback) };
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * `/media/<name>` -> CDN target, for the redirect branch only.
 *
 * Every miss on a pretty media URL used to cost a database read, and a cold
 * grid asks for a couple of dozen of them at once. Only redirects are held:
 * caching the byte-serving branch would pin images in function memory.
 */
const plateRedirectCache = new Map<string, { expiresAt: number; redirect: string }>();
const PLATE_REDIRECT_TTL_MS = 3_600_000;

export async function loadPublicPlate(filename: string): Promise<{
  redirect?: string;
  bytes?: Buffer;
  mime?: string;
  downloadName?: string;
} | null> {
  const hit = /^(.*)-(thumb|preview)\.(jpe?g|png|webp)$/i.exec(filename);
  if (!hit) return null;
  const slug = hit[1];
  const kind = hit[2] === "thumb" ? "thumbnail" : "preview";

  const cached = plateRedirectCache.get(filename);
  if (cached && cached.expiresAt > Date.now()) return { redirect: cached.redirect };
  if (cached) plateRedirectCache.delete(filename);

  const sql = await getSql();
  const held = await fromGuestCatalog(null, (catalog) => catalog.plate(slug, kind));
  const rows = held ? (held.value ? [held.value] : []) : await sql.query<{ id: string; path: string | null }>(
    `select w.id, a.path
     from wallpapers w
     left join wallpaper_assets a on a.wallpaper_id = w.id and a.kind = $2
     where (w.slug = $1 or w.id = $1) and w.status = 'approved'
     limit 1`,
    [slug, kind],
  );
  const row = rows[0];
  if (!row) return null;
  const remember = (redirect: string) => {
    if (plateRedirectCache.size > 2_000) plateRedirectCache.clear();
    plateRedirectCache.set(filename, { expiresAt: Date.now() + PLATE_REDIRECT_TTL_MS, redirect });
    return { redirect };
  };

  const path = row.path;
  if (!path || path.startsWith("/wallpapers/")) {
    return remember(
      kind === "thumbnail" ? `/wallpapers/thumbs/${row.id}.webp` : `/wallpapers/${row.id}.jpg`,
    );
  }
  // Approved public CDN images must be served by the image CDN itself.
  // Fetching their bytes into Vercel here consumes Fast Origin Transfer on
  // every CDN miss, even though R2 already exposes the same image publicly.
  // Retain the pretty URL as a cacheable redirect for SEO and stable links.
  if (path.startsWith("https://")) return remember(path);

  // Older database-backed media has no public R2 URL; keep its existing path.
  const id = path.startsWith("/api/media/") ? path.slice("/api/media/".length) : path;
  const { loadMediaFile } = await import("./storage");
  const file = await loadMediaFile(id);
  if (!file) return null;
  const ext = file.mime.includes("webp") ? "webp" : file.mime.includes("png") ? "png" : "jpg";
  return {
    bytes: file.bytes,
    mime: file.mime,
    downloadName: `${slug}-${kind}.${ext}`,
  };
}

