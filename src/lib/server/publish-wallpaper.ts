/**
 * Saves a new wallpaper, PFP or banner in ONE database statement.
 *
 * On Cloudflare every query opens its own connection to a database in the US,
 * about 0.3 s from Nepal. Saving the item, its files and its 15 tags one query
 * at a time took ~17 s a picture, and a query that got stuck held the upload
 * for 10 minutes and left the item published with only some of its tags. One
 * statement is one round trip, and it saves everything or nothing.
 */
import type { Sql } from "@/lib/db";

export type PublishFile = { id: string; mime: string; bytes: number; width: number; height: number; key: string };

export type PublishInput = {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  width: number;
  height: number;
  bytes: number;
  format: string;
  mime: string;
  aspect: string;
  deviceType: string;
  sha256: string;
  sourceSha256: string;
  slugBase: string;
  /** "/pfp/" or "/banner/"; a wallpaper has no canonical path of its own. */
  pathPrefix: string | null;
  altText: string;
  primaryKeyword: string;
  seoTitle: string;
  seoDescription: string;
  thumb: { path: string; width: number; height: number; bytes: number };
  preview: { path: string; width: number; height: number; bytes: number };
  originalPath: string;
  /** Rows for files already in storage. Empty when they were saved another way. */
  files: PublishFile[];
  tags: Array<{ id: string; slug: string; name: string }>;
  /** Early access: saved whole, but kept out of the gallery until its day. */
  early?: boolean;
};

export type PublishResult = { ok: true; slug: string } | { ok: false; error: "duplicate" };

const STATEMENT = `
with dup as (
  select id from wallpapers where (sha256 = $12 or source_sha256 = $13) and id <> $1 limit 1
),
pick as (
  select s.slug
  from (select case when n = 1 then $14::text when n <= 12 then $14 || '-' || n else $14 || '-' || left(md5($1), 6) end as slug, n
        from generate_series(1, 13) as n) s
  where not exists (select 1 from wallpapers w where w.slug = s.slug)
    and not exists (
      select 1 from seo_redirects r
      where r.from_path in ('/wallpaper/' || s.slug, '/pfp/' || s.slug, '/banner/' || s.slug))
  order by s.n limit 1
),
item as (
  insert into wallpapers
    (id, title, description, category_id, creator_id, access_type, status,
     width, height, file_size_bytes, format, aspect_ratio, device_type,
     sha256, source_sha256, published_at, slug, canonical_path, alt_text,
     primary_keyword, seo_title, seo_description, robots)
  select $1, $2, $3, $4, null,
         case when $23 then 'premium' else 'free' end, case when $23 then 'removed' else 'approved' end, $5, $6, $7, $8, $10, $11,
         $12, $13, now(), pick.slug, $15::text || pick.slug, $16, $17, $18, $19, 'index'
  from pick where not exists (select 1 from dup)
  returning id, slug
),
files as (
  insert into media_files (id, mime, bytes, width, height, data, storage, storage_key)
  select f.id, f.mime, f.bytes, f.width, f.height, ''::bytea, 'r2', f.key
  from item, jsonb_to_recordset($20::jsonb) as f(id text, mime text, bytes int, width int, height int, key text)
),
assets as (
  insert into wallpaper_assets (id, wallpaper_id, kind, bucket, path, width, height, bytes, mime, is_public)
  select a.id, item.id, a.kind, a.bucket, a.path, a.width, a.height, a.bytes, coalesce(a.mime, $9), a.is_public
  from item, jsonb_to_recordset($21::jsonb)
    as a(id text, kind text, bucket text, path text, width int, height int, bytes int, mime text, is_public boolean)
),
wanted as (
  select t.id, t.slug, t.name from jsonb_to_recordset($22::jsonb) as t(id text, slug text, name text)
),
existing_tags as (
  select tags.id from tags join wanted on wanted.slug = tags.slug
),
new_tags as (
  insert into tags (id, slug, name)
  select w.id, w.slug, w.name from wanted w, item
  where not exists (select 1 from tags where tags.slug = w.slug)
  order by w.slug
  on conflict (slug) do update set name = tags.name
  returning id
),
links as (
  insert into wallpaper_tags (wallpaper_id, tag_id)
  select item.id, t.id from item, (select id from existing_tags union select id from new_tags) t
  on conflict do nothing
)
select (select slug from item) as slug, (select id from dup) as duplicate`;

/** A stuck query answers after this long instead of holding the upload. */
const GIVE_UP_MS = 12_000;
const ATTEMPTS = 4;

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("publish timed out")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** The slug this item was already published under, or null. `now()` keeps the answer out of the read cache. */
async function alreadyPublished(sql: Sql, id: string): Promise<string | null> {
  const rows = await sql.query<{ slug: string }>(
    `select slug from wallpapers where id = $1 and now() is not null limit 1`,
    [id],
  );
  return rows[0]?.slug ?? null;
}

/**
 * Safe to repeat: the id belongs to this one upload, so an attempt that got
 * through without us hearing back is found again instead of being added twice.
 */
export async function publishWallpaper(sql: Sql, input: PublishInput, giveUpMs = GIVE_UP_MS): Promise<PublishResult> {
  const params = [
    input.id, input.title, input.description, input.categoryId, input.width, input.height,
    input.bytes, input.format, input.mime, input.aspect, input.deviceType, input.sha256,
    input.sourceSha256, input.slugBase || "wallpaper", input.pathPrefix, input.altText,
    input.primaryKeyword, input.seoTitle, input.seoDescription, JSON.stringify(input.files),
    JSON.stringify([
      { id: `${input.id}-athumb`, kind: "thumbnail", bucket: "public", mime: "image/jpeg", is_public: true, ...input.thumb },
      { id: `${input.id}-aprev`, kind: "preview", bucket: "public", mime: "image/jpeg", is_public: true, ...input.preview },
      {
        id: `${input.id}-aorig`, kind: "original", bucket: "protected", mime: input.mime, is_public: false,
        path: input.originalPath, width: input.width, height: input.height, bytes: input.bytes,
      },
    ]),
    JSON.stringify(input.tags),
    input.early ?? false,
  ];
  let failure: unknown;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      const [row] = await within(
        sql.query<{ slug: string | null; duplicate: string | null }>(STATEMENT, params),
        giveUpMs,
      );
      if (row?.slug) return { ok: true, slug: row.slug };
      if (row?.duplicate) return { ok: false, error: "duplicate" };
      throw new Error("publish returned nothing");
    } catch (err) {
      failure = err;
      console.error(`[publish] attempt ${attempt + 1}`, err instanceof Error ? err.message : err);
      // Another picture took the same slug or a shared new tag, or no answer came back.
      const slug = await within(alreadyPublished(sql, input.id), giveUpMs).catch(() => null);
      if (slug) return { ok: true, slug };
    }
  }
  throw failure;
}
