import { getSql } from "@/lib/db";
import type { ProCatalog, ProItem, ProOrigin } from "@/lib/pro/catalog";
import { dropItem, dueForMove, returnToGallery, settleGallery, type Gallery } from "@/lib/pro/gallery";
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
  async show({ id, from }) {
    const sql = await getSql();
    await sql.query(
      `update wallpapers set status = 'approved', access_type = 'free', updated_at = now()
       where id = $1 and access_type = 'premium'`,
      [from.wallpaperId],
    );
    await sql.query(`delete from seo_redirects where from_path = any($1::text[]) and to_path = $2`, [oldPages(from), designPath(id)]);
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
  const bucket = await publicBucket();
  if (item.from) {
    holdCatalog(await returnToGallery(store, bucket, gallery, item));
    if (item.from.moved) await invalidatePublicContent("pro: wallpaper free again");
  } else {
    holdCatalog(await dropItem(store, item.id));
  }
  await store.deleteFiles(item.id);
  if (item.marked) await bucket.delete(keyOf(item.marked));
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
    someone_elses: boolean;
    path: string;
    kind: string;
    mime: string;
    storage_key: string | null;
  }>(
    `select w.title, w.slug, w.canonical_path, w.status, a.path, a.kind, a.mime, m.storage_key,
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
  if (first.status !== "approved") return "Only a published wallpaper can go to Pro.";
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
