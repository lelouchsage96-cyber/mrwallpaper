/**
 * Catalog snapshot: a read-only copy of the public catalog that answers guest
 * reads without waking Neon.
 *
 * Why: Neon Free suspends the database after 5 idle minutes, and every wake
 * costs at least 5 minutes of compute. Crawlers walk 1,000+ wallpaper pages,
 * each a CDN miss in some region, so the database was woken ~95 times a day
 * even with day-long edge caching. Guest reads now run the same SQL against an
 * in-memory PGLite (Postgres in WASM) restored from this snapshot.
 *
 * - Built from Neon (`buildCatalogSnapshot`) after every admin change to public
 *   content, and at most about once a day otherwise (download counts and
 *   trending move slowly). Stored in R2 as a gzipped PGLite data directory.
 * - Each server instance restores it once, then checks R2 for a newer copy:
 *   on every page render (cheap conditional GET, so a CDN refill after a
 *   publish never re-renders from an old copy) and every 15 s otherwise.
 * - Holds only public catalog data: approved wallpapers and their assets and
 *   tags, categories, featured slots, SEO redirects, non-secret settings, and
 *   the date and wallpaper of recent downloads (no user ids). Wallpapers that
 *   are not approved keep only their id, slug and status, so their URLs can
 *   still answer "gone".
 * - Any failure (no snapshot yet, R2 down, a table it does not hold) falls back
 *   to Neon for that query, which is exactly the old behaviour.
 */
import type { PGlite } from "@electric-sql/pglite";
import { getLiveSql } from "@/lib/db";
import { buildSnapshot, restoreSnapshot } from "./catalog-snapshot-core";

const SNAPSHOT_KEY = "internal/catalog-snapshot.tar.gz";

/** Rebuild when the copy is older than this, on the next guest read. */
const MAX_AGE_MS = 24 * 60 * 60_000;
/** Between page renders, look for a newer copy at most this often. */
const RECHECK_MS = 15_000;
/** One instance asks for a rebuild at most this often. */
const REBUILD_THROTTLE_MS = 60 * 60_000;

export function catalogSnapshotEnabled(): boolean {
  const flag = (process.env.CATALOG_SNAPSHOT ?? "").trim().toLowerCase();
  if (flag === "off" || flag === "0" || flag === "false") return false;
  return Boolean(process.env.DATABASE_URL?.trim());
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

async function buildOnce(reason: string): Promise<void> {
  const started = Date.now();
  const { bytes, counts, readMs } = await buildSnapshot(await getLiveSql(), reason);
  const { r2Put } = await import("./r2");
  await r2Put(SNAPSHOT_KEY, bytes, "application/gzip");
  console.info(
    `[snapshot] built after ${reason}: ${Math.round(bytes.length / 1024)} KB, read ${readMs} ms, total ${Date.now() - started} ms; ${Object.entries(counts)
      .map(([name, n]) => `${name}=${n}`)
      .join(" ")}`,
  );
}

let chain: Promise<void> = Promise.resolve();
let queued: Promise<void> | null = null;

/**
 * Rebuild the snapshot from Neon. Calls made while a build is running join one
 * queued build that starts after it, so a burst of admin changes costs at most
 * two builds and the last one includes every change.
 */
export function rebuildCatalogSnapshot(reason: string): Promise<void> {
  if (!catalogSnapshotEnabled()) return Promise.resolve();
  if (queued) return queued;
  const next: Promise<void> = chain.then(async () => {
    if (queued === next) queued = null;
    await buildOnce(reason);
  });
  queued = next;
  chain = next.catch(() => undefined);
  return next;
}

let lastRebuildRequest = 0;

function requestRebuild(reason: string): void {
  const now = Date.now();
  if (now - lastRebuildRequest < REBUILD_THROTTLE_MS) return;
  lastRebuildRequest = now;
  const work = rebuildCatalogSnapshot(reason).catch((err) => {
    console.error(`[snapshot] rebuild (${reason}) failed`, err);
  });
  void import("@vercel/functions")
    .then(({ waitUntil }) => waitUntil(work))
    .catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

type Live = { pg: PGlite; etag: string | null; builtAt: number; checkedAt: number };

const state = globalThis as typeof globalThis & {
  __mrwallpaperSnapshot__?: Live | null;
  __mrwallpaperSnapshotRefreshAt__?: number;
};

async function restore(bytes: Buffer, etag: string | null): Promise<Live> {
  const { pg, builtAt } = await restoreSnapshot(bytes);
  return { pg, etag, builtAt, checkedAt: Date.now() };
}

async function refresh(): Promise<Live | null> {
  const current = state.__mrwallpaperSnapshot__ ?? null;
  try {
    const { r2GetIfChanged } = await import("./r2");
    const res = await r2GetIfChanged(SNAPSHOT_KEY, current?.etag ?? null);
    if (res.status === "unchanged" && current) {
      current.checkedAt = Date.now();
    } else if (res.status === "missing") {
      requestRebuild("missing snapshot");
      if (current) current.checkedAt = Date.now();
    } else if (res.status === "ok") {
      const started = Date.now();
      const next = await restore(res.bytes, res.etag).catch((err) => {
        // e.g. written by a different PGLite version: replace it.
        requestRebuild("unreadable snapshot");
        throw err;
      });
      state.__mrwallpaperSnapshot__ = next;
      console.info(
        `[snapshot] loaded ${Math.round(res.bytes.length / 1024)} KB in ${Date.now() - started} ms, built ${new Date(next.builtAt).toISOString()}`,
      );
      // Let queries already running on the old copy finish first.
      if (current) setTimeout(() => void current.pg.close().catch(() => undefined), 30_000);
    }
  } catch (err) {
    console.error("[snapshot] refresh failed", err instanceof Error ? err.message : err);
    if (current) current.checkedAt = Date.now();
  }
  const live = state.__mrwallpaperSnapshot__ ?? null;
  if (live && Date.now() - live.builtAt > MAX_AGE_MS) requestRebuild("daily refresh");
  return live;
}

/**
 * The snapshot database, or null when there is none (callers then use Neon).
 * `revalidate`: check R2 for a newer copy now rather than within 15 s.
 */
export async function catalogSnapshotDb(revalidate: boolean): Promise<PGlite | null> {
  const live = state.__mrwallpaperSnapshot__;
  if (live && !revalidate && Date.now() - live.checkedAt < RECHECK_MS) return live.pg;
  // Workers: a refresh started by another request can't be awaited here (that
  // request may end first). While one runs, answer from the current copy, or
  // from Neon when there is none yet; a refresh stuck longer than a minute is
  // treated as gone.
  const startedAt = state.__mrwallpaperSnapshotRefreshAt__ ?? 0;
  if (startedAt && Date.now() - startedAt < 60_000) return live?.pg ?? null;
  state.__mrwallpaperSnapshotRefreshAt__ = Date.now();
  try {
    const next = await refresh();
    return next?.pg ?? null;
  } finally {
    state.__mrwallpaperSnapshotRefreshAt__ = 0;
  }
}
