import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { buildSnapshot, restoreSnapshot, SNAPSHOT_PARSERS } from "./catalog-snapshot-core.ts";

// Production column types and indexes (Neon, December 2026) for the copied tables.
const SCHEMA = `
create table categories (id text primary key, slug text unique, name text, description text, cover_url text,
  sort_order integer, is_visible boolean, is_featured boolean, created_at timestamptz, seo_title text,
  seo_description text, alt_text text, canonical_path text, robots text, intro text);
create table wallpapers (id text primary key, title text, description text, category_id text, creator_id text,
  access_type text, status text, width integer, height integer, file_size_bytes integer, format text,
  aspect_ratio text, sha256 text, download_count integer, favorite_count integer, published_at timestamptz,
  created_at timestamptz, updated_at timestamptz, source_sha256 text, device_type text, slug text,
  seo_title text, seo_description text, alt_text text, canonical_path text, robots text, primary_keyword text);
create unique index wallpapers_slug_uidx on wallpapers (slug) where ((slug is not null) and (slug <> ''::text));
create index wallpapers_category_status_idx on wallpapers (category_id, status, published_at desc);
create table wallpaper_assets (id text primary key, wallpaper_id text, kind text, bucket text, path text,
  width integer, height integer, bytes integer, mime text, is_public boolean);
create index wallpaper_assets_wp_kind_idx on wallpaper_assets (wallpaper_id, kind);
create table tags (id text primary key, slug text unique, name text);
create index tags_lower_name_idx on tags (lower(name));
create table wallpaper_tags (wallpaper_id text, tag_id text, primary key (wallpaper_id, tag_id));
create table downloads (id text primary key, user_id text, wallpaper_id text, downloaded_at timestamptz,
  download_type text, source text, is_premium_user boolean, authorization_id text);
create index downloads_wp_idx on downloads (wallpaper_id);
create table featured_wallpapers (id text primary key, slot text, wallpaper_id text, starts_at timestamptz,
  ends_at timestamptz, priority integer);
create table seo_redirects (from_path text primary key, to_path text, status integer, created_at timestamptz);
create table app_settings (key text primary key, value jsonb, updated_at timestamptz);
create table favorites (user_id text, wallpaper_id text);

insert into categories values ('c1', 'anime', 'Anime', 'd', null, 1, true, false, now(), null, null, null, null, null, null);
insert into wallpapers values
  ('w1', 'Neon city', 'night', 'c1', null, 'free', 'approved', 1080, 1920, 1000, 'jpg', '9:16', 'sha', 5, 2,
   now() - interval '1 day', now(), now(), 'srcsha', 'phone', 'neon-city', 'SEO', 'Desc', 'alt', null, 'index', 'neon'),
  ('w2', 'Draft secret title', 'draft text', 'c1', 'creator', 'free', 'pending', 1080, 1920, 1000, 'jpg', '9:16', 'sha2', 0, 0,
   null, now(), now(), null, 'phone', 'draft-one', null, null, null, null, null, null),
  ('w3', 'Gone', 'removed', 'c1', null, 'free', 'removed', 1080, 1920, 1000, 'jpg', '9:16', 'sha3', 0, 0,
   now(), now(), now(), null, 'phone', 'gone-one', null, null, null, null, null, null);
insert into wallpaper_assets values ('a1', 'w1', 'thumbnail', 'b', 'w1/t.webp', 480, 853, 10, 'image/webp', true),
  ('a2', 'w2', 'thumbnail', 'b', 'w2/t.webp', 480, 853, 10, 'image/webp', true);
insert into tags values ('t1', 'city', 'City'), ('t2', 'secret', 'Secret');
insert into wallpaper_tags values ('w1', 't1'), ('w2', 't2');
insert into downloads values ('d1', 'user-1', 'w1', now() - interval '2 days', 'direct', 'web', false, null),
  ('d2', 'user-2', 'w1', now() - interval '90 days', 'direct', 'web', false, null);
insert into featured_wallpapers values ('f1', 'wotd', 'w1', now() - interval '1 day', null, 1);
insert into seo_redirects values ('/wallpaper/old', '/wallpaper/neon-city', 301, now());
insert into app_settings values ('feature_flags', '{"notifications_enabled": true}', now()),
  ('seo', '{"gaId": "G-1"}', now()), ('r2_secret_access_key', '"s3cr3t"', now()),
  ('web_push_vapid', '{"privateKey": "k"}', now()), ('daily_download_limit', '40', now());
`;

test("snapshot round trip keeps public data, drops private data, answers catalog SQL", async () => {
  const source = new PGlite({ parsers: SNAPSHOT_PARSERS });
  await source.exec(SCHEMA);
  const sourceSql = {
    query: async <T,>(text: string, params?: unknown[]) => (await source.query<T>(text, params)).rows,
  };
  const { bytes, counts } = await buildSnapshot(sourceSql, "test");
  await source.close();
  assert.deepEqual(counts, {
    categories: 1,
    wallpapers: 3,
    wallpaper_assets: 1,
    wallpaper_tags: 1,
    tags: 1,
    downloads: 1,
    featured_wallpapers: 1,
    seo_redirects: 1,
    app_settings: 3,
  });

  const { pg, builtAt } = await restoreSnapshot(bytes);
  try {
    assert.ok(Date.now() - builtAt < 60_000);

    // Approved wallpapers are complete, with real types; hashes are dropped.
    const w1 = (await pg.query<Record<string, unknown>>(`select * from wallpapers where id = 'w1'`)).rows[0];
    assert.equal(w1.title, "Neon city");
    assert.equal(w1.download_count, 5);
    assert.ok(w1.published_at instanceof Date);
    assert.equal(w1.sha256, null);
    assert.equal(w1.source_sha256, null);

    // Unpublished ones only keep what a "gone" or "missing" answer needs.
    const rest = (await pg.query<Record<string, unknown>>(
      `select id, slug, status, title, description, creator_id from wallpapers where id <> 'w1' order by id`,
    )).rows;
    assert.deepEqual(rest, [
      { id: "w2", slug: "draft-one", status: "pending", title: "", description: null, creator_id: null },
      { id: "w3", slug: "gone-one", status: "removed", title: "", description: null, creator_id: null },
    ]);

    // Settings: secrets never leave Neon; jsonb stays jsonb.
    const settings = (await pg.query<{ key: string; value: unknown }>(`select key, value from app_settings order by key`)).rows;
    assert.deepEqual(settings.map((s) => s.key), ["daily_download_limit", "feature_flags", "seo"]);
    assert.deepEqual(settings.find((s) => s.key === "seo")?.value, { gaId: "G-1" });

    // Downloads: recent only, no user ids.
    const downloads = (await pg.query<Record<string, unknown>>(`select * from downloads`)).rows;
    assert.equal(downloads.length, 1);
    assert.equal(downloads[0].user_id, null);

    // Production indexes came along.
    const idx = (await pg.query<{ indexname: string }>(`select indexname from pg_indexes where schemaname = 'public'`)).rows.map((r) => r.indexname);
    assert.ok(idx.includes("wallpapers_slug_uidx"));
    assert.ok(idx.includes("tags_lower_name_idx"));

    // Catalog SQL in the shape the app sends (trending + thumbnail subquery, count -> number).
    const trending = (await pg.query<{ id: string; recent: number; thumbnail_url: string }>(
      `select w.id, coalesce(rd.recent, 0) as recent,
              (select a.path from wallpaper_assets a where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as thumbnail_url
       from wallpapers w
       left join (select wallpaper_id, count(*)::int as recent from downloads
                  where downloaded_at > now() - interval '30 days' group by wallpaper_id) rd on rd.wallpaper_id = w.id
       where w.status = 'approved' order by recent desc limit $1`,
      [24],
    )).rows;
    assert.deepEqual(trending, [{ id: "w1", recent: 1, thumbnail_url: "w1/t.webp" }]);
    const count = (await pg.query<{ n: number }>(`select count(*) as n from wallpapers`)).rows[0];
    assert.equal(count.n, 3);

    // A table it does not hold fails, so the caller falls back to Neon.
    await assert.rejects(pg.query(`select * from favorites`));
  } finally {
    await pg.close();
  }
});
