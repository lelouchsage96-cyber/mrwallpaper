/**
 * Guest catalogue: the public catalogue held in memory, answering the same
 * reads the site's SQL does, so visitors and crawlers do not keep Neon awake.
 *
 * Neon Free sleeps after 5 quiet minutes and allows about 13 awake hours a day.
 * Crawlers alone ask for ~15,000 pages a day, so on Cloudflare (where the
 * Postgres-in-WASM snapshot does not fit) the database never slept.
 *
 * Every method returns rows in the shape of the SQL it stands in for (named in
 * each comment), so the mapping code in `src/lib/server/queries.ts` is shared
 * and Neon stays a drop-in fallback. When a query there changes, change it here
 * too. `src/lib/guest-catalog.test.ts` covers the ordering and matching rules.
 *
 * Pure: no server, database or app imports beyond the query parser. Loading and
 * building live in `src/lib/server/guest-catalog-store.ts`.
 */
import { searchGroups } from "./search-terms.ts";

type Text = string | null;
/** One approved item, as an array to keep the file small. Order matters. */
export type PackedWallpaper = [
  id: string, slug: Text, title: string, description: Text, altText: Text,
  categoryId: string, accessType: "free" | "premium", downloads: number, favorites: number,
  format: Text, deviceType: Text, width: number | null, height: number | null,
  fileSize: number | null, creatorId: Text, seoTitle: Text, seoDescription: Text,
  primaryKeyword: Text, canonicalPath: Text, robots: Text,
  /** Microseconds since 1970, like Postgres stores them. */
  publishedUs: number | null, createdUs: number | null, updatedUs: number | null,
  thumb: Text, preview: Text, previewWidth: number | null, previewHeight: number | null, original: Text,
  tags: number[],
];

export type CatalogCategory = {
  id: string; slug: string; name: string; description: string; cover_url: Text;
  sort_order: number; is_visible: boolean; is_featured: boolean; intro: Text;
  seo_title: Text; seo_description: Text; canonical_path: Text; robots: Text;
};

export type CatalogData = {
  v: 1;
  /** When it was read from Neon (ms). */
  builtAt: number;
  tags: string[];
  firstTags: string[];
  wallpapers: PackedWallpaper[];
  /** Not approved: only what an old URL needs to answer "gone". */
  hidden: Array<[id: string, slug: Text, status: string, canonicalPath: Text]>;
  categories: CatalogCategory[];
  /** Last 35 days: which item and when (ms). No user ids. */
  downloads: Array<[wallpaperId: string, atMs: number]>;
  featured: Array<[slot: string, wallpaperId: string]>;
  redirects: Array<[from: string, to: string, status: number]>;
  settings: Record<string, unknown>;
};

export type ItemKind = "wallpaper" | "pfp" | "banner";
/** One design's name and where it belongs, for the A to Z pages. */
export type NameRow = {
  id: string; slug: Text; title: string; kind: ItemKind;
  category_slug: string; category_name: string; category_order: number;
};
export type DeviceChoice = "all" | "phone" | "tablet";

/** Settings the guest pages read. Never add a secret one: the list is the filter. */
export const GUEST_SETTINGS = [
  "feature_flags", "maintenance_mode", "ads_enabled", "daily_download_limit",
  "adsense_client", "adsense_banner_slot", "adsense_feed_slot", "adsense_anchor_slot",
  "ad_mediation", "ads_display_ecpm", "seo",
];

/** Reads the whole catalogue in one round trip as one JSON text. $1 = GUEST_SETTINGS. */
export const CATALOG_SQL = `with
tg as (
  select t.id, t.name, (row_number() over (order by t.name, t.id) - 1)::int as i
  from tags t
  where exists (
    select 1 from wallpaper_tags wt join wallpapers w on w.id = wt.wallpaper_id
    where wt.tag_id = t.id and w.status = 'approved')
),
wtg as (
  select wt.wallpaper_id, json_agg(tg.i order by tg.i) as tags
  from wallpaper_tags wt join tg on tg.id = wt.tag_id
  group by wt.wallpaper_id
),
ast as (
  select a.wallpaper_id,
         max(a.path) filter (where a.kind = 'thumbnail') as thumb,
         max(a.path) filter (where a.kind = 'preview') as preview,
         max(a.width) filter (where a.kind = 'preview') as preview_w,
         max(a.height) filter (where a.kind = 'preview') as preview_h,
         max(a.path) filter (where a.kind = 'original') as original
  from wallpaper_assets a
  group by a.wallpaper_id
)
select json_build_object(
  'v', 1,
  'builtAt', (extract(epoch from now()) * 1000)::bigint,
  'tags', (select coalesce(json_agg(tg.name order by tg.i), '[]') from tg),
  'firstTags', (select coalesce(json_agg(x.name), '[]') from (select name from tags order by name asc limit 8) x),
  'wallpapers', (select coalesce(json_agg(json_build_array(
      w.id, w.slug, w.title, w.description, w.alt_text, w.category_id, w.access_type,
      w.download_count, w.favorite_count, w.format, w.device_type, w.width, w.height,
      w.file_size_bytes, w.creator_id, w.seo_title, w.seo_description, w.primary_keyword,
      w.canonical_path, w.robots,
      (extract(epoch from w.published_at) * 1000000)::bigint,
      (extract(epoch from w.created_at) * 1000000)::bigint,
      (extract(epoch from w.updated_at) * 1000000)::bigint,
      s.thumb, s.preview, s.preview_w, s.preview_h, s.original,
      coalesce(g.tags, '[]'::json)
    ) order by w.id), '[]')
    from wallpapers w
    left join ast s on s.wallpaper_id = w.id
    left join wtg g on g.wallpaper_id = w.id
    where w.status = 'approved'),
  'hidden', (select coalesce(json_agg(json_build_array(w.id, w.slug, w.status, w.canonical_path) order by w.id), '[]')
    from wallpapers w where w.status is distinct from 'approved'),
  'categories', (select coalesce(json_agg(to_json(c) order by c.sort_order, c.name), '[]') from (
      select id, slug, name, description, cover_url, sort_order, is_visible, is_featured,
             intro, seo_title, seo_description, canonical_path, robots from categories) c),
  'downloads', (select coalesce(json_agg(json_build_array(d.wallpaper_id, (extract(epoch from d.downloaded_at) * 1000)::bigint)), '[]')
    from downloads d where d.downloaded_at > now() - interval '35 days'),
  'featured', (select coalesce(json_agg(json_build_array(f.slot, f.wallpaper_id) order by f.priority desc, f.starts_at desc), '[]')
    from featured_wallpapers f),
  'redirects', (select coalesce(json_agg(json_build_array(r.from_path, r.to_path, r.status)), '[]') from seo_redirects r),
  'settings', (select coalesce(json_object_agg(s.key, s.value), '{}') from app_settings s where s.key = any($1::text[]))
)::text as body`;

type Item = {
  id: string; slug: Text; title: string; description: Text; altText: Text;
  category: CatalogCategory; accessType: "free" | "premium"; downloads: number; favorites: number;
  format: Text; deviceType: Text; width: number | null; height: number | null;
  fileSize: number | null; creatorId: Text; seoTitle: Text; seoDescription: Text;
  primaryKeyword: Text; canonicalPath: Text; robots: Text;
  published: number | null; created: number | null; updated: number | null;
  thumb: Text; preview: Text; previewWidth: number | null; previewHeight: number | null; original: Text;
  tags: number[]; kind: ItemKind; still: boolean;
  /** Lower-cased text, made on first use. */
  text?: { title: string; alt: string; description: string; keyword: string; all: string; tags: string[]; tagText: string };
};

export type MemoryCard = {
  id: string; slug: Text; title: string; category_id: string; alt_text: Text;
  category_name: string; category_slug: string; access_type: "free" | "premium";
  download_count: number; favorite_count: number; format: Text; device_type: Text;
  width: number | null; height: number | null; thumbnail_url: Text; is_favorite: false;
};

const VIDEO = new Set(["mp4", "mov", "webm"]);
const DAY_MS = 86_400_000;

function kindOf(path: Text): ItemKind {
  if (path?.startsWith("/pfp/")) return "pfp";
  if (path?.startsWith("/banner/")) return "banner";
  return "wallpaper";
}

/** Postgres `like`, case-sensitive: `%` any run, `_` one character, `\` escapes. */
export function likeTest(pattern: string): (value: string) => boolean {
  const inner = pattern.slice(1, -1);
  if (pattern.length >= 2 && pattern.startsWith("%") && pattern.endsWith("%") && !/[%_\\]/.test(inner)) {
    return (value) => value.includes(inner);
  }
  let source = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === "%") source += ".*";
    else if (ch === "_") source += ".";
    else {
      const literal = ch === "\\" && i + 1 < pattern.length ? pattern[(i += 1)] : ch;
      source += literal.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
    }
  }
  const re = new RegExp(`^${source}$`, "su");
  return (value) => re.test(value);
}

/** Descending, with missing values last (`nulls last`) or first (plain `desc`). */
const desc = (a: number | null, b: number | null, nullsLast = false): number => {
  if (a === b) return 0;
  if (a === null) return nullsLast ? 1 : -1;
  if (b === null) return nullsLast ? -1 : 1;
  return b - a;
};
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export type CardOrder = "trending" | "week" | "fresh" | "downloads" | "favorites" | "premium";

export class GuestCatalog {
  readonly builtAt: number;
  readonly data: CatalogData;
  private readonly items: Item[] = [];
  private readonly byId = new Map<string, Item>();
  private readonly bySlug = new Map<string, Item>();
  private readonly tagsLower: string[];
  private byTag: Map<string, Item[]> | null = null;

  constructor(data: CatalogData) {
    if (data?.v !== 1 || !Array.isArray(data.wallpapers) || data.wallpapers.length === 0 || !data.categories?.length) {
      throw new Error("Unusable guest catalogue");
    }
    this.data = data;
    this.builtAt = data.builtAt;
    this.tagsLower = data.tags.map((name) => name.toLowerCase());
    const categories = new Map(data.categories.map((category) => [category.id, category]));
    for (const row of data.wallpapers) {
      const category = categories.get(row[5]);
      if (!category) continue;
      const item: Item = {
        id: row[0], slug: row[1], title: row[2], description: row[3], altText: row[4],
        category, accessType: row[6], downloads: row[7], favorites: row[8],
        format: row[9], deviceType: row[10], width: row[11], height: row[12],
        fileSize: row[13], creatorId: row[14], seoTitle: row[15], seoDescription: row[16],
        primaryKeyword: row[17], canonicalPath: row[18], robots: row[19],
        published: row[20], created: row[21], updated: row[22],
        thumb: row[23], preview: row[24], previewWidth: row[25], previewHeight: row[26], original: row[27],
        tags: row[28], kind: kindOf(row[18]), still: row[9] === null || !VIDEO.has(row[9]),
      };
      this.items.push(item);
      this.byId.set(item.id, item);
      if (item.slug) this.bySlug.set(item.slug, item);
    }
  }

  // -- shared pieces --------------------------------------------------------

  private find(key: string): Item | undefined {
    return this.byId.get(key) ?? this.bySlug.get(key);
  }

  private of(kind: ItemKind): Item[] {
    return this.items.filter((item) => item.kind === kind && item.still);
  }

  private text(item: Item) {
    return (item.text ??= (() => {
      const tags = item.tags.map((index) => this.tagsLower[index]);
      const title = item.title.toLowerCase();
      const description = (item.description ?? "").toLowerCase();
      const keyword = (item.primaryKeyword ?? "").toLowerCase();
      return {
        title, description, keyword,
        alt: (item.altText ?? "").toLowerCase(),
        all: `${title} ${description} ${keyword}`,
        tags, tagText: tags.join("\n"),
      };
    })());
  }

  /** `with tag_matches as (...)`: how many of these tag names each item carries. */
  private sharedTags(names: string[]): Map<Item, number> {
    if (!this.byTag) {
      this.byTag = new Map();
      for (const item of this.items) {
        for (const index of item.tags) {
          const name = this.tagsLower[index];
          const list = this.byTag.get(name);
          if (list) list.push(item);
          else this.byTag.set(name, [item]);
        }
      }
    }
    const counts = new Map<Item, number>();
    for (const name of new Set(names)) {
      for (const item of this.byTag.get(name) ?? []) counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    return counts;
  }

  /** RECENT_DOWNLOADS_SQL (30 days) and WEEK_DOWNLOADS_SQL (7 days). */
  private recent(days: number, now = Date.now()): Map<string, number> {
    const since = now - days * DAY_MS;
    const counts = new Map<string, number>();
    for (const [id, at] of this.data.downloads) if (at > since) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }

  private onDevice(item: Item, device: DeviceChoice): boolean {
    return device === "all" || item.deviceType === "both" || item.deviceType === device;
  }

  private card(item: Item): MemoryCard {
    return {
      id: item.id, slug: item.slug, title: item.title, category_id: item.category.id, alt_text: item.altText,
      category_name: item.category.name, category_slug: item.category.slug, access_type: item.accessType,
      download_count: item.downloads, favorite_count: item.favorites, format: item.format,
      device_type: item.deviceType, width: item.width, height: item.height, thumbnail_url: item.thumb,
      is_favorite: false,
    };
  }

  // -- lists ----------------------------------------------------------------

  /** fetchCardList */
  cardList(opts: {
    order: CardOrder; limit: number; offset?: number; categoryId?: string; categoryIds?: string[];
    access?: "free" | "premium"; search?: string; device?: DeviceChoice; publishedBefore?: string;
  }): MemoryCard[] {
    let rows = this.of("wallpaper");
    if (opts.categoryId) rows = rows.filter((item) => item.category.id === opts.categoryId);
    if (opts.categoryIds?.length) rows = rows.filter((item) => opts.categoryIds!.includes(item.category.id));
    if (opts.access === "premium" || opts.order === "premium") rows = rows.filter((item) => item.accessType === "premium");
    if (opts.publishedBefore) {
      const before = Date.parse(opts.publishedBefore) * 1000;
      rows = rows.filter((item) => item.published !== null && item.published < before);
    }
    const search = opts.search?.trim().toLowerCase();
    if (search) {
      const hit = likeTest(`%${search}%`);
      rows = rows.filter((item) => {
        const text = this.text(item);
        return hit(text.title) || hit(item.category.name.toLowerCase()) || text.tags.some(hit);
      });
    }
    const device = opts.device ?? "phone";
    rows = rows.filter((item) => this.onDevice(item, device));
    const recent = opts.order === "week" ? this.recent(7) : opts.order === "trending" ? this.recent(30) : null;
    const newest = (a: Item, b: Item) => desc(a.published, b.published);
    const compare: Record<CardOrder, (a: Item, b: Item) => number> = {
      fresh: (a, b) => desc(a.published, b.published, true) || desc(a.created, b.created),
      downloads: (a, b) => b.downloads - a.downloads || newest(a, b),
      favorites: (a, b) => b.favorites - a.favorites || b.downloads - a.downloads,
      premium: (a, b) => b.downloads - a.downloads,
      trending: (a, b) => this.momentum(recent!, a, b),
      week: (a, b) => this.momentum(recent!, a, b),
    };
    const offset = opts.offset ?? 0;
    return rows.sort(compare[opts.order]).slice(offset, offset + opts.limit).map((item) => this.card(item));
  }

  /** Recent downloads first, then ALL_TIME_ORDER. */
  private momentum(recent: Map<string, number>, a: Item, b: Item): number {
    return (
      (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) ||
      b.downloads - a.downloads ||
      b.favorites - a.favorites ||
      desc(a.published, b.published)
    );
  }

  /** fetchCardsByIds ("wallpaper") and fetchPfpCardsByIds ("pfp") */
  cardsByIds(ids: string[], kind: ItemKind): MemoryCard[] {
    return ids
      .map((id) => this.byId.get(id))
      .filter((item): item is Item => Boolean(item && item.still && item.kind === kind))
      .map((item) => this.card(item));
  }

  /** fetchCollectionNeighbors */
  neighbors(source: { id: string; categoryId: string; deviceType: string }): Array<MemoryCard & { side: "previous" | "next" }> {
    const current = this.byId.get(source.id);
    if (!current) return [];
    const device: DeviceChoice = source.deviceType === "tablet" ? "tablet" : "phone";
    const at = (item: Item) => item.published ?? item.created ?? 0;
    const compare = (a: Item, b: Item) => at(a) - at(b) || compareText(a.id, b.id);
    let previous: Item | null = null;
    let next: Item | null = null;
    for (const item of this.items) {
      if (item === current || item.kind !== "wallpaper" || !item.still) continue;
      if (item.category.id !== source.categoryId || !this.onDevice(item, device)) continue;
      if (compare(item, current) > 0) {
        if (!previous || compare(item, previous) < 0) previous = item;
      } else if (!next || compare(item, next) > 0) next = item;
    }
    return [
      ...(previous ? [{ ...this.card(previous), side: "previous" as const }] : []),
      ...(next ? [{ ...this.card(next), side: "next" as const }] : []),
    ];
  }

  /**
   * The items that come after this one in its collection, newest to oldest and
   * then round again, leaving out the first (the "next" arrow already links
   * it). Every item therefore gets the same number of links from these.
   */
  following(source: { id: string; categoryId: string; deviceType: string }, limit: number): MemoryCard[] {
    const device: DeviceChoice = source.deviceType === "tablet" ? "tablet" : "phone";
    const at = (item: Item) => item.published ?? item.created ?? 0;
    const ring = this.of("wallpaper")
      .filter((item) => item.category.id === source.categoryId && this.onDevice(item, device))
      .sort((a, b) => at(b) - at(a) || compareText(b.id, a.id));
    const start = ring.findIndex((item) => item.id === source.id);
    if (start < 0) return [];
    return [...ring.slice(start + 1), ...ring.slice(0, start)].slice(1, 1 + limit).map((item) => this.card(item));
  }

  /** The detail query shared by fetchDetail and fetchPfpDetail, with its tags. */
  detail(key: string, kind: ItemKind) {
    const item = this.find(key);
    if (!item || item.kind !== kind || !item.still) return null;
    return {
      row: {
        ...this.card(item),
        description: item.description ?? "",
        file_size_bytes: item.fileSize ?? 0,
        creator_id: item.creatorId, seo_title: item.seoTitle, seo_description: item.seoDescription,
        primary_keyword: item.primaryKeyword, canonical_path: item.canonicalPath, robots: item.robots,
        published_at: item.published === null ? null : new Date(Math.floor(item.published / 1000)),
        preview_url: item.preview, preview_width: item.previewWidth, preview_height: item.previewHeight,
        original_url: item.original,
      },
      tags: item.tags.map((index) => this.data.tags[index]),
    };
  }

  /** fetchSimilarCards. `patterns` are `%term%`, `tags` lower case. */
  similar(source: {
    id: string; categoryId: string; tags: string[]; patterns: string[]; keyword: string; device: DeviceChoice; limit: number;
  }) {
    const shared = this.sharedTags(source.tags);
    const tests = source.patterns.map((pattern) => likeTest(pattern));
    const rows = [];
    for (const item of this.items) {
      if (item.kind !== "wallpaper" || !item.still || item.id === source.id || !this.onDevice(item, source.device)) continue;
      const sharedTags = shared.get(item) ?? 0;
      const sameCategory = item.category.id === source.categoryId;
      const text = this.text(item);
      const keywordMatch = source.keyword !== "" && text.keyword === source.keyword ? 1 : 0;
      if (!sameCategory && sharedTags === 0 && keywordMatch === 0) continue;
      const textHits = tests.filter((hit) => hit(text.all) || hit(text.tagText)).length;
      rows.push({
        ...this.card(item),
        same_category: sameCategory, shared_tags: sharedTags, text_hits: textHits, keyword_match: keywordMatch,
        similarity_score:
          (sameCategory ? 35 : 0) + Math.min(sharedTags, 3) * 28 + Math.min(textHits, 4) * 9 + keywordMatch * 22,
      });
    }
    return rows
      .sort(
        (a, b) =>
          b.similarity_score - a.similarity_score ||
          b.shared_tags - a.shared_tags ||
          b.text_hits - a.text_hits ||
          b.download_count - a.download_count ||
          b.favorite_count - a.favorite_count,
      )
      .slice(0, source.limit);
  }

  /** fetchSimilarPfpCards */
  sameKind(source: { id: string; categoryId: string }, kind: ItemKind, limit: number): MemoryCard[] {
    const near = (item: Item) => (item.category.id === source.categoryId ? 0 : 1);
    return this.of(kind)
      .filter((item) => item.id !== source.id)
      .sort(
        (a, b) =>
          near(a) - near(b) || b.downloads - a.downloads || b.favorites - a.favorites || desc(a.published, b.published),
      )
      .slice(0, limit)
      .map((item) => this.card(item));
  }

  /** fetchMatchingKindCards. `tags` lower case. */
  matchingKind(source: { id: string; categoryId: string; tags: string[] }, kind: ItemKind, limit: number) {
    const shared = this.sharedTags(source.tags);
    const near = (item: Item) => (item.category.id === source.categoryId ? 0 : 1);
    return this.of(kind)
      .filter((item) => item.id !== source.id && (shared.has(item) || near(item) === 0))
      .sort(
        (a, b) =>
          (shared.get(b) ?? 0) - (shared.get(a) ?? 0) ||
          near(a) - near(b) || b.downloads - a.downloads || desc(a.published, b.published),
      )
      .slice(0, limit)
      .map((item) => ({ ...this.card(item), shared_tags: shared.get(item) ?? 0 }));
  }

  // -- search ---------------------------------------------------------------

  /** The main query of searchWallpapersV2. */
  searchWallpapers(opts: {
    q?: string; categoryId?: string; access?: "free" | "premium"; device: DeviceChoice;
    shape?: "landscape" | "portrait"; order?: "relevance" | "sort";
    sort: "latest" | "trending" | "week" | "downloads" | "favorites"; limit: number; offset: number;
  }): Array<{ id: string; relevance: number; matched_groups: number }> {
    const { phrase, groups } = searchGroups(opts.q ?? "");
    const searching = Boolean(phrase && groups.length > 0);
    const tests = groups.map((group) => group.map((term) => likeTest(`%${term}%`)));
    const minimum = groups.length <= 2 ? groups.length : Math.max(2, groups.length - 1);
    const startsWith = likeTest(`${phrase}%`);
    const contains = likeTest(`%${phrase}%`);
    const rows: Array<{ item: Item; relevance: number; matched: number }> = [];
    for (const item of this.of("wallpaper")) {
      if (opts.categoryId && item.category.id !== opts.categoryId) continue;
      if (opts.access && item.accessType !== opts.access) continue;
      if (!this.onDevice(item, opts.device)) continue;
      // `width > height` is unknown, so false, when either is missing.
      if (opts.shape && (item.width === null || item.height === null)) continue;
      if (opts.shape === "landscape" && !(item.width! > item.height!)) continue;
      if (opts.shape === "portrait" && !(item.width! <= item.height!)) continue;
      if (!searching) {
        rows.push({ item, relevance: 0, matched: 0 });
        continue;
      }
      const text = this.text(item);
      const name = item.category.name.toLowerCase();
      const slug = item.category.slug.toLowerCase().replaceAll("-", " ");
      const device = (item.deviceType ?? "phone").toLowerCase();
      let relevance = 0;
      let matched = 0;
      for (const group of tests) {
        const any = (value: string) => group.some((hit) => hit(value));
        const score =
          (any(text.title) ? 18 : 0) +
          (any(name) || any(slug) ? 12 : 0) +
          (text.tags.some(any) ? 10 : 0) +
          (any(text.keyword) ? 14 : 0) +
          (any(text.alt) ? 6 : 0) +
          (any(text.description) ? 4 : 0) +
          (any(device) ? 3 : 0);
        relevance += score;
        if (score > 0) matched += 1;
      }
      if (matched < minimum) continue;
      relevance +=
        (text.title === phrase ? 150 : 0) +
        (startsWith(text.title) ? 100 : 0) +
        (name === phrase || slug === phrase ? 90 : 0) +
        (text.tags.includes(phrase) ? 85 : 0) +
        (text.keyword === phrase ? 95 : 0) +
        (contains(text.title) ? 60 : 0) +
        (contains(text.keyword) ? 55 : 0);
      rows.push({ item, relevance, matched });
    }
    const recent = opts.sort === "week" ? this.recent(7) : opts.sort === "trending" ? this.recent(30) : new Map();
    const base = (a: Item, b: Item): number => {
      if (opts.sort === "latest") return desc(a.published, b.published, true) || desc(a.created, b.created);
      if (opts.sort === "downloads") return b.downloads - a.downloads || desc(a.published, b.published, true);
      if (opts.sort === "favorites") return b.favorites - a.favorites || b.downloads - a.downloads;
      return (
        (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) ||
        b.downloads - a.downloads || b.favorites - a.favorites || desc(a.published, b.published, true)
      );
    };
    // Portrait lists squares first: `(width < height) asc`.
    const tall = (item: Item) => (opts.shape === "portrait" && item.width! < item.height! ? 1 : 0);
    const ranked = phrase && opts.order !== "sort";
    return rows
      .sort((a, b) => tall(a.item) - tall(b.item) || (ranked ? b.relevance - a.relevance : 0) || base(a.item, b.item))
      .slice(opts.offset, opts.offset + opts.limit)
      .map((row) => ({ id: row.item.id, relevance: row.relevance, matched_groups: row.matched }));
  }

  /** searchPfpCards */
  searchKind(opts: {
    kind: ItemKind; order?: CardOrder; limit: number; offset?: number; categoryId?: string; search?: string;
  }): Array<MemoryCard & { matched_groups: number }> {
    const { phrase, groups } = searchGroups(opts.search ?? "");
    const tests = phrase ? groups.map((group) => group.map((term) => likeTest(`%${term}%`))) : [];
    const minimum = groups.length <= 2 ? groups.length : groups.length - 1;
    const contains = likeTest(`%${phrase}%`);
    const rows: Array<{ item: Item; relevance: number; matched: number }> = [];
    for (const item of this.of(opts.kind)) {
      if (opts.categoryId && item.category.id !== opts.categoryId) continue;
      let relevance = 0;
      let matched = 0;
      if (tests.length > 0) {
        const text = this.text(item);
        const name = item.category.name.toLowerCase();
        const slug = item.category.slug.toLowerCase().replaceAll("-", " ");
        for (const group of tests) {
          const any = (value: string) => group.some((hit) => hit(value));
          const score =
            (any(text.title) ? 18 : 0) +
            (any(name) || any(slug) ? 12 : 0) +
            (text.tags.some(any) ? 10 : 0) +
            (any(text.keyword) || any(text.alt) || any(text.description) ? 4 : 0);
          relevance += score;
          if (score > 0) matched += 1;
        }
        if (matched < minimum) continue;
        relevance +=
          (text.title === phrase ? 150 : 0) + (contains(text.title) ? 60 : 0) + (name === phrase ? 90 : 0);
      }
      rows.push({ item, relevance, matched });
    }
    const order = opts.order ?? "trending";
    const recent = order === "week" ? this.recent(7) : order === "trending" ? this.recent(30) : null;
    const compare = (a: (typeof rows)[number], b: (typeof rows)[number]): number => {
      const [x, y] = [a.item, b.item];
      if (order === "fresh") return desc(x.published, y.published, true) || desc(x.created, y.created);
      if (order === "downloads") return y.downloads - x.downloads || desc(x.published, y.published);
      if (order === "favorites") return y.favorites - x.favorites || y.downloads - x.downloads || desc(x.published, y.published);
      return b.relevance - a.relevance || this.momentum(recent ?? new Map(), x, y);
    };
    const offset = opts.offset ?? 0;
    return rows
      .sort(compare)
      .slice(offset, offset + opts.limit)
      .map((row) => ({ ...this.card(row.item), matched_groups: row.matched }));
  }

  /** loadVocabulary: words in tags, titles and category names, with weights. */
  vocabulary(kind: ItemKind): Array<{ text: string; n: number }> {
    const words = new Map<string, number>();
    const add = (text: string, n: number) => {
      for (const word of text.split(/[^a-z0-9]+/)) if (word.length >= 3) words.set(word, (words.get(word) ?? 0) + n);
    };
    const categories = new Set<CatalogCategory>();
    for (const item of this.items) {
      if (item.kind !== kind) continue;
      const text = this.text(item);
      for (const tag of text.tags) add(tag, 1);
      add(text.title, 1);
      categories.add(item.category);
    }
    for (const category of categories) add(category.name.toLowerCase(), 50);
    return [...words].map(([text, n]) => ({ text, n }));
  }

  /** Phone wallpapers with the text the guessing game reads (`wallpaper-quiz.ts`). */
  quizItems() {
    return this.of("wallpaper")
      .filter((item) => this.onDevice(item, "phone") && item.thumb !== null)
      .map((item) => ({
        id: item.id, downloads: item.downloads, title: item.title, keyword: item.primaryKeyword,
        tags: item.tags.map((index) => this.data.tags[index]), alt: item.altText,
        description: item.description, category: item.category.slug,
      }));
  }

  /** The two item queries of loadSuggestIndex. */
  suggestRows() {
    const items = this.of("wallpaper");
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const index of item.tags) {
        const length = [...this.data.tags[index]].length;
        if (length < 2 || length > 40) continue;
        counts.set(this.tagsLower[index], (counts.get(this.tagsLower[index]) ?? 0) + 1);
      }
    }
    return {
      tags: [...counts].filter(([, n]) => n >= 2).map(([name, n]) => ({ name, n })),
      titles: items.map((item) => ({
        id: item.id, slug: item.slug, title: item.title, category_name: item.category.name,
        thumbnail_url: item.thumb, download_count: item.downloads,
      })),
    };
  }

  // -- categories -----------------------------------------------------------

  /** The most downloaded item's thumbnail, per category. */
  private covers(kind: ItemKind): Map<string, string> {
    const best = new Map<string, Item>();
    for (const item of this.of(kind)) {
      if (item.thumb === null) continue;
      const top = best.get(item.category.id);
      if (!top || item.downloads > top.downloads || (item.downloads === top.downloads && desc(item.published, top.published, true) < 0)) {
        best.set(item.category.id, item);
      }
    }
    return new Map([...best].map(([id, item]) => [id, item.thumb!]));
  }

  /** fetchCategories (the file is already in sort_order, name order). */
  categories(): CatalogCategory[] {
    const covers = this.covers("wallpaper");
    return this.data.categories
      .filter((category) => category.is_visible)
      .map((category) => ({ ...category, cover_url: category.cover_url ?? covers.get(category.id) ?? null }));
  }

  /** The covers query of fetchPfpCategories. */
  kindCovers(kind: ItemKind): Array<{ id: string; cover_url: string | null }> {
    const covers = this.covers(kind);
    const present = new Set(this.of(kind).map((item) => item.category.id));
    return this.data.categories
      .filter((category) => category.is_visible && present.has(category.id))
      .map((category) => ({ id: category.id, cover_url: covers.get(category.id) ?? null }));
  }

  /** fetchCategoryStats */
  categoryStats(): Array<{ category_id: string; wallpaper_count: number; recent_downloads: number }> {
    const recent = this.recent(30);
    const stats = new Map<string, { category_id: string; wallpaper_count: number; recent_downloads: number }>();
    for (const item of this.of("wallpaper")) {
      const row = stats.get(item.category.id) ?? { category_id: item.category.id, wallpaper_count: 0, recent_downloads: 0 };
      row.wallpaper_count += 1;
      row.recent_downloads += recent.get(item.id) ?? 0;
      stats.set(item.category.id, row);
    }
    return [...stats.values()];
  }

  /** fetchCategoryTopTags: every kind of approved item in the category counts. */
  topTags(categoryId: string): string[] {
    const counts = new Map<string, number>();
    for (const item of this.items) {
      if (item.category.id !== categoryId) continue;
      for (const index of item.tags) counts.set(this.tagsLower[index], (counts.get(this.tagsLower[index]) ?? 0) + 1);
    }
    return [...counts]
      .filter(([, n]) => n >= 3)
      .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
      .slice(0, 40)
      .map(([name]) => name);
  }

  /** countKind (videos count too, as in the SQL). */
  count(kind: ItemKind, categoryId?: string): number {
    return this.items.filter((item) => item.kind === kind && (!categoryId || item.category.id === categoryId)).length;
  }

  // -- single lookups -------------------------------------------------------

  /** lookupWallpaperRef and lookupPfpRef: any status, so an old URL answers "gone". */
  ref(key: string, kind: ItemKind): { id: string; slug: string | null; status: string } | null {
    const item = this.find(key);
    if (item?.kind === kind) return { id: item.id, slug: item.slug, status: "approved" };
    const hidden = this.data.hidden.find(([id, slug, , path]) => (id === key || slug === key) && kindOf(path) === kind);
    return hidden ? { id: hidden[0], slug: hidden[1], status: hidden[2] } : null;
  }

  /** fetchSeoRedirect */
  redirect(fromPath: string): { to_path: string; status: number } | null {
    const row = this.data.redirects.find(([from]) => from === fromPath);
    return row ? { to_path: row[1], status: row[2] } : null;
  }

  /** loadPublicPlate: any kind of approved item, by slug or id. */
  plate(key: string, kind: "thumbnail" | "preview"): { id: string; path: string | null } | null {
    const item = this.find(key);
    return item ? { id: item.id, path: kind === "thumbnail" ? item.thumb : item.preview } : null;
  }

  /** fetchFeaturedIds (the file is already in priority order). */
  featured(slot: string): string[] {
    return this.data.featured.filter(([name]) => name === slot).map(([, id]) => id);
  }

  /** The rows of an `app_settings` read. Keys outside GUEST_SETTINGS are never held. */
  settings(keys: string[]): Array<{ key: string; value: unknown }> {
    return keys.filter((key) => key in this.data.settings).map((key) => ({ key, value: this.data.settings[key] }));
  }

  /** Tag names of these items (fetchMatchingSets). */
  tagNames(ids: string[]): Array<{ wallpaper_id: string; names: string[] }> {
    return ids
      .map((id) => this.byId.get(id))
      .filter((item): item is Item => Boolean(item && item.tags.length > 0))
      .map((item) => ({ wallpaper_id: item.id, names: item.tags.map((index) => this.data.tags[index]) }));
  }

  /** The item rows of fetchSitemapEntries and fetchPfpSitemapEntries. */
  sitemapRows(kind: ItemKind) {
    return this.of(kind)
      .filter((item) => item.robots === null || item.robots === "index")
      .sort((a, b) => desc(a.updated, b.updated))
      .slice(0, 5000)
      .map((item) => ({
        id: item.id, slug: item.slug, title: item.title,
        updated_at: new Date(Math.floor((item.updated ?? 0) / 1000)) as unknown as string,
        category_slug: item.category.slug, preview_url: item.preview,
      }));
  }

  /** fetchNameRows: every indexable item in a visible category, in no particular order. */
  nameRows(): NameRow[] {
    return this.items
      .filter((item) => item.still && item.category.is_visible && (item.robots === null || item.robots === "index"))
      .map((item) => ({
        id: item.id, slug: item.slug, title: item.title, kind: item.kind,
        category_slug: item.category.slug, category_name: item.category.name,
        category_order: item.category.sort_order,
      }));
  }

  /** The category rows of fetchSitemapEntries. */
  sitemapCategories(minimum: number): Array<{ slug: string }> {
    const sizes = new Map(this.categoryStats().map((row) => [row.category_id, row.wallpaper_count]));
    return this.data.categories
      .filter((category) => category.is_visible && (category.robots === null || category.robots === "index"))
      .filter((category) => (sizes.get(category.id) ?? 0) >= minimum)
      .map(({ slug }) => ({ slug }));
  }
}
