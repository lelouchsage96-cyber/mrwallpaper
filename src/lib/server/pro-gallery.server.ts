import { getSql } from "@/lib/db";
import { findItem, sniffImage, type ProCatalog, type ProItem, type ProOrigin } from "@/lib/pro/catalog";
import { dropItems, dueForMove, dueToOpen, returnToGallery, settleGallery, type Gallery } from "@/lib/pro/gallery";
import type { ProBucket, ProStore } from "@/lib/pro/store";
import { holdCatalog } from "./pro.server";
import { invalidatePublicContent } from "./public-cache";

/** The free gallery's side of Pro: its public bucket, its rows and its page addresses. */

async function publicBucket(): Promise<ProBucket> {
  const { env } = (await import(/* @vite-ignore */ "cloudflare:workers")) as unknown as { env: { WALLPAPER_FILES?: ProBucket } };
  if (!env.WALLPAPER_FILES) throw new Error("pro: no public bucket here");
  return env.WALLPAPER_FILES;
}

const publicUrl = (key: string) => `${(process.env.R2_PUBLIC_URL || "https://cdn.mrwallpaper.org").trim().replace(/\/$/, "")}/${key}`;
const keyOf = (url: string) => decodeURI(new URL(url).pathname.slice(1));

/** Stores the small marked picture where every visitor's browser can keep it, and returns its address. */
export async function publishMarked(itemId: string, bytes: ArrayBuffer): Promise<string> {
  const key = `pro/${itemId}-${crypto.randomUUID().slice(0, 8)}.jpg`;
  await (await publicBucket()).put(key, bytes, {
    httpMetadata: { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" },
  });
  return publicUrl(key);
}

export async function removeMarked(item: ProItem): Promise<void> {
  if (item.marked) await (await publicBucket()).delete(keyOf(item.marked));
}

/** Gives a design its marked picture. One that has it already, or is gone by now, is left alone. */
export async function markItem(store: ProStore, id: string, bytes: ArrayBuffer): Promise<boolean> {
  if (sniffImage(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength))) !== "image/jpeg") return false;
  const found = findItem(await store.catalog(), id);
  if (!found || found.item.marked) return Boolean(found);
  const marked = await publishMarked(id, bytes);
  let used = false;
  const next = await store.changeCatalog((catalog) => {
    const item = findItem(catalog, id)?.item;
    used = Boolean(item && !item.marked);
    if (item && used) item.marked = marked;
    return catalog;
  });
  holdCatalog(next);
  if (!used) await removeMarked({ ...found.item, marked });
  return true;
}

const designPath = (id: string) => `/pro?design=${id}`;
const oldPages = (from: ProOrigin) => [...new Set([from.path, `/wallpaper/${from.wallpaperId}`])];

const gallery: Gallery = {
  async hide(designs) {
    const sql = await getSql();
    const pages = designs.flatMap(({ id, from }) => oldPages(from).map((path) => ({ path, to: designPath(id) })));
    // 302: the page comes back when the wallpaper is made free again.
    await sql.query(
      `insert into seo_redirects (from_path, to_path, status)
       select from_path, to_path, 302 from unnest($1::text[], $2::text[]) as pages(from_path, to_path)
       on conflict (from_path) do update set to_path = excluded.to_path, status = excluded.status`,
      [pages.map(({ path }) => path), pages.map(({ to }) => to)],
    );
    await sql.query(
      `update wallpapers set status = 'removed', access_type = 'premium', updated_at = now() where id = any($1::text[])`,
      [designs.map(({ from }) => from.wallpaperId)],
    );
  },
  async show(designs) {
    const sql = await getSql();
    const early = designs.filter((item) => item.opensAt !== undefined).map(({ from }) => from.wallpaperId);
    // The day an early one opens is the day it is new to everyone.
    await sql.query(
      `update wallpapers set status = 'approved', access_type = 'free', updated_at = now(),
              published_at = case when id = any($2::text[]) then now() else published_at end
       where id = any($1::text[]) and access_type = 'premium'`,
      [designs.map(({ from }) => from.wallpaperId), early],
    );
    await sql.query(`delete from seo_redirects where from_path = any($1::text[]) and to_path = any($2::text[])`, [
      designs.flatMap(({ from }) => oldPages(from)),
      designs.map(({ id }) => designPath(id)),
    ]);
  },
};

/** Moves what is due after any change to the packs. Costs nothing when nothing is. */
export async function settle(store: ProStore, catalog: ProCatalog): Promise<ProCatalog> {
  if (dueForMove(catalog).length === 0) return holdCatalog(catalog);
  const next = holdCatalog(await settleGallery(store, await publicBucket(), gallery, catalog));
  await invalidatePublicContent("pro: wallpapers moved");
  return next;
}

/** Takes a design out of Pro. One that came from the free gallery goes back there; any other is deleted. */
export async function takeOut(store: ProStore, item: ProItem): Promise<void> {
  if (item.from) {
    if ((await makeFree(store, [item])).length === 0) throw new Error("pro: its files can't be put back");
    return;
  }
  holdCatalog(await dropItems(store, [item.id]));
  await Promise.all([store.deleteFiles(item.id), removeMarked(item)]);
}

async function makeFree(store: ProStore, items: ProItem[]): Promise<ProItem[]> {
  const back = await returnToGallery(store, await publicBucket(), gallery, items);
  holdCatalog(await store.catalog());
  await Promise.all(back.flatMap((item) => [store.deleteFiles(item.id), removeMarked(item)]));
  if (back.some((item) => item.from?.moved || item.opensAt !== undefined)) await invalidatePublicContent("pro: free for everyone");
  return back;
}

/**
 * Opens early wallpapers whose day has come. A visit notices it from the date
 * in the packs' own file, so the database is only woken for the opening itself,
 * once for all that are due.
 */
export async function openEarly(store: ProStore, catalog: ProCatalog): Promise<void> {
  const now = Date.now();
  const due = dueToOpen(catalog, now);
  if (due.length === 0 || !(await store.claim("opening", now, 2 * 60_000))) return;
  const opened = await makeFree(store, due);
  await tellFollowers(opened.flatMap((item) => (item.from ? [item.from.wallpaperId] : [])));
}

/** What publishing does for any other wallpaper, now that everyone can see it. */
async function tellFollowers(wallpaperIds: string[]): Promise<void> {
  if (wallpaperIds.length === 0) return;
  const sql = await getSql();
  const rows = await sql.query<{ wallpaperId: string; categoryId: string; categoryName: string; categorySlug: string }>(
    `select distinct on (c.id) w.id as "wallpaperId", c.id as "categoryId", c.name as "categoryName", c.slug as "categorySlug"
     from wallpapers w join categories c on c.id = w.category_id where w.id = any($1::text[])`,
    [wallpaperIds],
  );
  const { notifyTasteSubscribersForWallpaper } = await import("./notify");
  for (const row of rows) await notifyTasteSubscribersForWallpaper(row);
}

export type Candidate = { title: string; original: string; from: ProOrigin };

/** A free wallpaper that may become Pro, or the reason it may not, in words for the admin. */
export async function candidate(wallpaperId: string, adminId: string): Promise<Candidate | string> {
  const sql = await getSql();
  const rows = await sql.query<{
    title: string;
    slug: string | null;
    canonical_path: string | null;
    status: string;
    access_type: string;
    someone_elses: boolean;
    path: string;
    kind: string;
    mime: string;
    storage_key: string | null;
  }>(
    `select w.title, w.slug, w.canonical_path, w.status, w.access_type, a.path, a.kind, a.mime, m.storage_key,
            exists (select 1 from wallpaper_submissions s where s.published_wallpaper_id = w.id and s.user_id <> $2) as someone_elses
     from wallpapers w
     join wallpaper_assets a on a.wallpaper_id = w.id
     left join media_files m on a.path like '/api/media/%' and m.id = substring(a.path from 12) and m.storage = 'r2'
     where w.id = $1`,
    [wallpaperId, adminId],
  );
  const first = rows[0];
  const original = rows.find((row) => row.kind === "original");
  if (!first || !original) return "That wallpaper wasn't found.";
  // A premium one that isn't in a pack yet is an early upload that broke off half way.
  if (first.status !== "approved" && first.access_type !== "premium") return "Only a published wallpaper can go to Pro.";
  if (first.someone_elses) return "Someone else sent this one in, so it stays free.";
  if (/^\/(?:pfp|banner)\//.test(first.canonical_path ?? "")) return "Only wallpapers can go to Pro for now.";
  const files = rows.map((row) => row.storage_key ?? (row.path.startsWith("https://") ? keyOf(row.path) : null));
  if (!original.mime.startsWith("image/") || files.includes(null)) return "This one is stored in an older way and can't move yet.";
  return {
    title: first.title,
    original: original.path,
    from: {
      wallpaperId,
      path: `/wallpaper/${first.slug || wallpaperId}`,
      files: [...new Set(files as string[])],
      moved: false,
    },
  };
}
