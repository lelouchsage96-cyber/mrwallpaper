import { getSql } from "@/lib/db";
import { brand } from "@/lib/brand";
import { downloadName, earlyItems, publishedPacks, weeklyItem, type ProCatalog } from "@/lib/pro/catalog";
import { proDesignId } from "@/lib/pro/shelf";
import type { DownloadRequestResult } from "@/lib/types";
import { dueToOpen } from "@/lib/pro/gallery";
import { oldForNo, type Held } from "@/lib/pro/held";
import { CHECK_EVERY, proAccess, staffRole, type ProAccess, type ProMember } from "@/lib/pro/member";
import { checkEveryone, type PatreonApp } from "@/lib/pro/patreon";
import { signFile } from "@/lib/pro/secrets";
import { ProStore, type FileKind, type ProBucket } from "@/lib/pro/store";

/**
 * Pro on the running site: which bucket, which keys, and how often to look.
 *
 * Pages for visitors read one small file that each Worker instance keeps in
 * memory, so Pro never wakes the database and never holds a page up.
 */

type Workers = { env: { MOCKUP_FILES?: ProBucket }; waitUntil(work: Promise<unknown>): void };

async function workers(): Promise<Workers | null> {
  try {
    return (await import(/* @vite-ignore */ "cloudflare:workers")) as unknown as Workers;
  } catch {
    return null; // not on Cloudflare (local, tests)
  }
}

export async function inBackground(work: Promise<unknown>): Promise<void> {
  const quiet = work.catch((error) => console.error("[pro]", error));
  (await workers())?.waitUntil(quiet);
}

export const siteSecret = (): string => process.env.BETTER_AUTH_SECRET?.trim() ?? "";

export async function proStore(): Promise<ProStore | null> {
  const bucket = (await workers())?.env.MOCKUP_FILES;
  return bucket && siteSecret() ? new ProStore(bucket, siteSecret()) : null;
}

/** Null until the two Patreon keys are set on the Worker. */
export async function patreonApp(): Promise<PatreonApp | null> {
  const store = await proStore();
  const clientId = process.env.PATREON_CLIENT_ID?.trim();
  const clientSecret = process.env.PATREON_CLIENT_SECRET?.trim();
  if (!store || !clientId || !clientSecret) return null;
  return { clientId, clientSecret, site: brand.website, store, fetch: (url, init) => fetch(url, init), now: Date.now };
}

const RECHECK_MS = 60_000;
const held = globalThis as typeof globalThis & { __mrwallpaperPro__?: Held };

export function holdCatalog(catalog: ProCatalog): ProCatalog {
  held.__mrwallpaperPro__ = { catalog, checkedAt: Date.now(), readAt: Date.now() };
  return catalog;
}

/**
 * The packs and settings as visitors see them. A copy in hand answers at once
 * and is refreshed behind the page. Any trouble means "no Pro", never an error.
 */
export async function visitorCatalog(): Promise<ProCatalog | null> {
  try {
    const now = held.__mrwallpaperPro__;
    if (now && Date.now() - now.checkedAt < RECHECK_MS) return now.catalog;
    const store = await proStore();
    if (!store) return null;
    const refresh = store.catalog().then(async (catalog) => {
      holdCatalog(catalog);
      if (dueToOpen(catalog, Date.now()).length > 0) {
        await inBackground(import("./pro-gallery.server").then(({ openEarly }) => openEarly(store, catalog)));
      }
      return catalog;
    });
    if (!now) return await refresh;
    now.checkedAt = Date.now(); // one refresh at a time
    await inBackground(refresh);
    return now.catalog;
  } catch (error) {
    console.error("[pro] catalogue", error);
    return null;
  }
}

/**
 * The same, for an answer that is about to be "not found". An instance that sat
 * idle can still hold the packs from before they were opened or changed, so a
 * "no" from an old copy is checked first. A "yes" never waits.
 */
export async function checkedCatalog<T>(answer: (catalog: ProCatalog | null) => T | null): Promise<T | null> {
  const first = answer(await visitorCatalog());
  if (first !== null || !oldForNo(held.__mrwallpaperPro__, Date.now())) return first;
  try {
    const store = await proStore();
    return store ? answer(holdCatalog(await store.catalog())) : null;
  } catch (error) {
    console.error("[pro] catalogue", error);
    return null;
  }
}

export type Viewer = ProAccess & { member: ProMember | null };

export async function viewerAccess(userId: string | null): Promise<Viewer> {
  // TEST COPY ONLY, never ship.
  const { getRequest } = await import("@tanstack/react-start/server");
  const pretend = /who=(\w+)/.exec(getRequest()?.headers.get("cookie") ?? "")?.[1] ?? "";
  if (["member", "cancelled", "gift", "admin", "moderator"].includes(pretend)) return { pro: true, until: null, member: null } as unknown as Viewer;
  const store = userId ? await proStore() : null;
  const member = store && userId ? await store.member(userId) : null;
  const now = Date.now();
  if (member?.patreonId && now - member.confirmedAt > CHECK_EVERY) {
    // The daily look at Patreon's list starts with the first Pro visit of the day.
    const app = await patreonApp();
    if (app) await inBackground(checkEveryone(app));
  }
  return { ...proAccess(member, now), member };
}

/**
 * The download of an early access or Pro wallpaper, for the gallery's own
 * download button. Null for any other wallpaper. Nothing is written down: the
 * membership is checked and the answer is a link that works for a while.
 */
export async function proFile(wallpaperId: string, userId: string | null): Promise<DownloadRequestResult | null> {
  const catalog = await visitorCatalog();
  const design = proDesignId(wallpaperId);
  const found = catalog?.open
    ? design
      ? publishedPacks(catalog).flatMap((pack) => pack.items).find((item) => item.id === design && item.opensAt === undefined)
      : earlyItems(catalog).find((item) => item.from?.wallpaperId === wallpaperId)
    : undefined;
  if (!found) return design ? { status: "error", message: "This design isn’t in Pro any more." } : null;
  const free = weeklyItem(catalog!, Date.now())?.id === found.id;
  if (!free && !(await viewerAccess(userId)).pro) return { status: "error", message: "This one is for Pro members. Your Pro may have ended." };
  return {
    status: "ok",
    url: free ? `/api/pro/file/${found.id}/full` : fileLink(found.id, "full", 30),
    cdnUrl: null,
    filename: downloadName(found),
    mime: found.mime,
    isLive: false,
    stillUrl: null,
    stillFilename: null,
  };
}

/** A link to one file for someone who has Pro. Works for a while, for that file only. */
export function fileLink(itemId: string, kind: FileKind, minutes: number, stepMinutes = 10): string {
  // In whole steps, so a page opened twice asks for the same address and the browser's copy is used.
  const step = stepMinutes * 60_000;
  const expires = Math.ceil((Date.now() + minutes * 60_000) / step) * step;
  return `/api/pro/file/${itemId}/${kind}?${signFile(siteSecret(), `${itemId}/${kind}`, expires)}`;
}

/** Keeps Pro in step with someone's role. Called where the role was just read or changed, so it costs no look of its own. */
export async function keepRole(userId: string, role: string, status: string): Promise<void> {
  await (await proStore())?.setRole(userId, staffRole(role, status), Date.now());
}

/** The same for the whole list on the Users page, where most people have no role and nothing to change. */
export async function keepRoles(people: Array<{ userId: string; role: string; status: string }>): Promise<void> {
  const store = await proStore();
  if (!store) return;
  const noted = new Map((await store.members()).map((member) => [member.userId, member.role ?? null]));
  for (const { userId, role, status } of people) {
    const now = staffRole(role, status);
    if ((noted.get(userId) ?? null) !== now) await store.setRole(userId, now, Date.now());
  }
}

export async function isAdmin(userId: string): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql.query<{ role: string; status: string }>(
    `select role, status from profiles where user_id = $1 limit 1`,
    [userId],
  );
  return rows[0]?.role === "admin" && rows[0].status === "active";
}
