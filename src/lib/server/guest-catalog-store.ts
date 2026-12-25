/**
 * Loads and rebuilds the guest catalogue (`src/lib/guest-catalog.ts`) on
 * Cloudflare, so visitors and crawlers are answered without waking Neon.
 *
 * - The copy is one gzipped JSON file (~0.5 MB) in the site's private bucket.
 * - It is rebuilt from Neon after every admin change to public content, once
 *   per burst of changes, and about once a day otherwise, because download
 *   counts and trending move slowly.
 * - Each Worker instance keeps it in memory and looks for a newer one at most
 *   every 30 seconds, so a published wallpaper shows everywhere in about a minute.
 * - Signed-in visitors, admin, downloads and every write still use Neon, and so
 *   does any read this copy cannot answer (no file yet, storage down).
 *
 * `GUEST_CATALOG=off` on the Worker sends every read to Neon again.
 */
import { getRequest } from "@tanstack/react-start/server";
import { snapshotEligible } from "@/lib/catalog-snapshot-policy";
import { getLiveSql } from "@/lib/db";
import { CATALOG_SQL, GUEST_SETTINGS, GuestCatalog, type CatalogData } from "@/lib/guest-catalog";

const RECHECK_MS = 30_000;
const MAX_AGE_MS = 24 * 60 * 60_000;
/** Changes that arrive within this time of each other share one rebuild. */
const SETTLE_MS = 8_000;
/** Only one instance rebuilds an old copy in this time. */
const LOCK_MS = 10 * 60_000;
/** A slow storage check must not hold a page up when there is a copy in hand. */
const RECHECK_TIMEOUT_MS = 1_500;

const FILE = `${__CATALOG_PREFIX__}/catalog-v1.json.gz`;
const CHANGED = `${__CATALOG_PREFIX__}/changed`;
const LOCK = `${__CATALOG_PREFIX__}/lock`;

type StoredHead = { etag: string; uploaded: Date };
type StoredFile = StoredHead & { body?: ReadableStream<Uint8Array>; text(): Promise<string> };
type Condition = { etagMatches?: string; etagDoesNotMatch?: string };
type Bucket = {
  get(key: string, options?: { onlyIf?: Condition }): Promise<StoredFile | null>;
  head(key: string): Promise<StoredHead | null>;
  put(key: string, value: ArrayBuffer | string, options?: { onlyIf?: Condition }): Promise<StoredHead | null>;
};
type Workers = { env: { MOCKUP_FILES?: Bucket }; waitUntil(work: Promise<unknown>): void };

type Held = { catalog: GuestCatalog; etag: string; checkedAt: number };
const state = globalThis as typeof globalThis & {
  __mrwallpaperGuestCatalog__?: Held;
  __mrwallpaperGuestRebuildAt__?: number;
};

const enabled = (): boolean =>
  __DEPLOY_TARGET__ === "cloudflare" && !/^(off|0|false)$/i.test((process.env.GUEST_CATALOG ?? "").trim());

async function workers(): Promise<{ bucket: Bucket; waitUntil: Workers["waitUntil"] } | null> {
  try {
    const mod = (await import(/* @vite-ignore */ "cloudflare:workers")) as unknown as Workers;
    return mod.env.MOCKUP_FILES ? { bucket: mod.env.MOCKUP_FILES, waitUntil: mod.waitUntil } : null;
  } catch {
    return null;
  }
}

/** Results computed from the previous copy must not outlive it. */
function forgetComputedReads(): void {
  const caches = globalThis as {
    __mrwallpaperPublicReadCache__?: Map<string, unknown>;
    __mrwallpaperExploreCache__?: Map<string, unknown>;
  };
  caches.__mrwallpaperPublicReadCache__?.clear();
  caches.__mrwallpaperExploreCache__?.clear();
}

function hold(data: CatalogData, etag: string): GuestCatalog {
  const catalog = new GuestCatalog(data);
  state.__mrwallpaperGuestCatalog__ = { catalog, etag, checkedAt: Date.now() };
  forgetComputedReads();
  return catalog;
}

async function build(bucket: Bucket, reason: string): Promise<void> {
  const started = Date.now();
  const sql = await getLiveSql();
  const [row] = await sql.query<{ body: string }>(CATALOG_SQL, [GUEST_SETTINGS]);
  // Refuses an empty or broken catalogue, so a bad read never replaces a good copy.
  const data = JSON.parse(row.body) as CatalogData;
  new GuestCatalog(data);
  const zipped = await new Response(
    new Response(row.body).body!.pipeThrough(new CompressionStream("gzip")),
  ).arrayBuffer();
  const stored = await bucket.put(FILE, zipped);
  if (stored) hold(data, stored.etag);
  console.info(
    `[guest-catalog] built after ${reason}: ${data.wallpapers.length} items, ${Math.round(zipped.byteLength / 1024)} KB, ${Date.now() - started} ms`,
  );
}

/** Rebuild after an admin change. Resolves when this change's part is done. */
export async function rebuildGuestCatalog(reason: string): Promise<void> {
  if (!enabled()) return;
  const cf = await workers();
  if (!cf) return;
  const mark = crypto.randomUUID();
  // Storage takes about one write a second to the same file, and a bulk upload
  // publishes faster than that. A mark that never lands only costs an extra rebuild.
  let marked = false;
  for (let attempt = 0; attempt < 6 && !marked; attempt += 1) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 500 + Math.random() * 1_000));
    marked = await cf.bucket.put(CHANGED, mark).then(
      () => true,
      () => false,
    );
  }
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  // A later change has taken over: its rebuild includes this one.
  const latest = marked ? await cf.bucket.get(CHANGED) : null;
  if (latest && (await latest.text()) !== mark) return;
  try {
    await build(cf.bucket, reason);
  } catch (err) {
    console.error("[guest-catalog] build failed, trying once more", err);
    await build(cf.bucket, reason);
  }
}

/** Missing, unreadable or a day old: one instance rebuilds it, in the background. */
function requestRebuild(cf: { bucket: Bucket; waitUntil: Workers["waitUntil"] }, reason: string): void {
  const now = Date.now();
  if (now - (state.__mrwallpaperGuestRebuildAt__ ?? 0) < LOCK_MS) return;
  state.__mrwallpaperGuestRebuildAt__ = now;
  cf.waitUntil(
    (async () => {
      const lock = await cf.bucket.head(LOCK);
      if (lock && Date.now() - lock.uploaded.getTime() < LOCK_MS) return;
      // The very first time there is no lock to compare with; two builds then do no harm.
      const won = await cf.bucket.put(LOCK, reason, lock ? { onlyIf: { etagMatches: lock.etag } } : undefined);
      if (won) await build(cf.bucket, reason);
    })().catch((err) => console.error(`[guest-catalog] rebuild (${reason}) failed`, err)),
  );
}

async function load(): Promise<GuestCatalog | null> {
  const held = state.__mrwallpaperGuestCatalog__;
  if (held && Date.now() - held.checkedAt < RECHECK_MS) return held.catalog;
  const cf = await workers();
  if (!cf) return null;
  let catalog = held?.catalog ?? null;
  if (held) held.checkedAt = Date.now(); // one check at a time per instance
  try {
    const check = cf.bucket.get(FILE, held ? { onlyIf: { etagDoesNotMatch: held.etag } } : undefined);
    const file = held
      ? await Promise.race([
          check,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), RECHECK_TIMEOUT_MS)),
        ])
      : await check;
    if (file === null) requestRebuild(cf, "missing copy");
    else if (file?.body) {
      const text = await new Response(file.body.pipeThrough(new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).text();
      catalog = hold(JSON.parse(text) as CatalogData, file.etag);
    }
  } catch (err) {
    console.error("[guest-catalog] load failed", err instanceof Error ? err.message : err);
    if (!catalog) requestRebuild(cf, "unreadable copy");
  }
  if (catalog && Date.now() - catalog.builtAt > MAX_AGE_MS) requestRebuild(cf, "daily refresh");
  return catalog;
}

/** One answer per request, so a page never mixes two copies. */
const perRequest = new WeakMap<Request, Promise<GuestCatalog | null>>();

async function guestCatalog(): Promise<GuestCatalog | null> {
  if (!enabled()) return null;
  let request: Request | undefined;
  try {
    request = getRequest();
  } catch {
    return null; // outside a request
  }
  if (!request) return null;
  let pending = perRequest.get(request);
  if (!pending) {
    pending = snapshotEligible({
      method: request.method,
      url: request.url,
      cookie: request.headers.get("cookie"),
      authorization: request.headers.get("authorization"),
    })
      ? load()
      : Promise.resolve(null);
    perRequest.set(request, pending);
  }
  return pending;
}

/**
 * A guest read answered from the copy, or undefined when Neon must answer:
 * signed in, an admin or write request, no copy, or the copy failed.
 */
export async function fromGuestCatalog<T>(
  userId: string | null,
  read: (catalog: GuestCatalog) => T,
): Promise<{ value: T } | undefined> {
  if (userId) return undefined;
  const catalog = await guestCatalog();
  if (!catalog) return undefined;
  try {
    return { value: read(catalog) };
  } catch (err) {
    console.error("[guest-catalog] read failed, Neon answers", err);
    return undefined;
  }
}

/**
 * The copy itself, whoever asks, for reads that are the same for every visitor
 * and have no Neon version (the guessing game). Null when there is no copy.
 */
export async function sharedCatalog(): Promise<GuestCatalog | null> {
  return enabled() ? load() : null;
}
