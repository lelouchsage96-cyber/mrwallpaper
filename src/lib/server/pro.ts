import { createServerFn } from "@tanstack/react-start";
import type { Written } from "./pro-naming.server";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  downloadName,
  EARLY_DAYS,
  EARLY_PACK,
  findItem,
  isShowing,
  ITEM_ID,
  moreEarly,
  onePeek,
  proPageData,
  proTeasers,
  safeJoinUrl,
  weekNumber,
  weeklyItem,
  type OneDesign,
  type ProCatalog,
  type ProPack,
  type ProPageData,
  type ProPeek,
  type ProTeasers,
} from "@/lib/pro/catalog";
import { PRIVATE_DOCUMENT_CACHE } from "@/lib/cache-headers";
import { newMember, paidAccess, proAccess, type ProMember, type StaffRole } from "@/lib/pro/member";
import { shelfOf, type ShelfCard } from "@/lib/pro/shelf";
import { inOwnWords, toShow, typed, withNames, withOwnWords } from "@/lib/pro/naming";
import { optionalAuthMiddleware } from "@/lib/server/optional-auth";

const server = () => import("./pro.server");

class ForbiddenError extends Error {
  readonly status = 403;
  constructor() {
    super("Forbidden");
    this.name = "ForbiddenError";
  }
}

const itemId = z.string().regex(ITEM_ID);

/* ------------------------------------------------------------------ */
/* Visitors                                                            */
/* ------------------------------------------------------------------ */

/** The few Pro designs mixed into the gallery. The same for everyone, and never from the database. */
export const getProTeasers = createServerFn({ method: "GET" }).handler(async (): Promise<ProTeasers | null> => {
  const { visitorCatalog } = await server();
  return proTeasers(await visitorCatalog(), Date.now());
});

/** The Pro page. The same for everyone; what a member may open comes from `getMyPro`. */
export const getProPage = createServerFn({ method: "GET" }).handler(async (): Promise<ProPageData | null> => {
  const { checkedCatalog } = await server();
  return checkedCatalog((catalog) => proPageData(catalog, Date.now()));
});

/** More early wallpapers for the Pro page, a few rows at a time. */
export const getMoreEarly = createServerFn({ method: "GET" })
  .validator(z.object({ from: z.number().int().min(0).max(10_000) }))
  .handler(async ({ data }): Promise<ProPeek[]> => {
    const { visitorCatalog } = await server();
    return moreEarly(await visitorCatalog(), data.from);
  });

/** A design that a link leads to, when the page didn't come with it. */
export const getProDesign = createServerFn({ method: "GET" })
  .validator(z.object({ id: itemId }))
  .handler(async ({ data }): Promise<OneDesign> => {
    const { checkedCatalog } = await server();
    return checkedCatalog((catalog) => onePeek(catalog, data.id));
  });

export type MyPro = {
  signedIn: boolean;
  connected: boolean;
  pro: boolean;
  /** Cancelled, and Pro stays until then. */
  until: number | null;
  status: ProMember["status"];
  gift: boolean;
  /** The role here that Pro comes with. */
  role: StaffRole | null;
  /** Clear pictures of the locked designs, for someone who has Pro. */
  pictures: Record<string, string>;
  /** Early access and Pro wallpapers as ordinary ones, to mix into the gallery. */
  shelf: ShelfCard[];
};

const NOBODY: MyPro = { signedIn: false, connected: false, pro: false, until: null, status: "none", gift: false, role: null, pictures: {}, shelf: [] };

export const getMyPro = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .handler(async ({ context }): Promise<MyPro> => {
    if (!context.userId) return NOBODY;
    const { fileLink, viewerAccess, visitorCatalog } = await server();
    const { member, pro, until } = await viewerAccess(context.userId);
    const pictures: MyPro["pictures"] = {};
    const catalog = pro ? await visitorCatalog() : null;
    for (const pack of catalog?.packs ?? []) {
      // The same address for an hour, so moving around the gallery loads each picture once.
      if (pack.published) for (const item of pack.items) pictures[item.id] = fileLink(item.id, "card", 60, 60);
    }
    return {
      signedIn: true,
      connected: Boolean(member?.patreonId),
      pro,
      until,
      status: member?.status ?? "none",
      gift: member?.gift ?? false,
      role: member?.role ?? null,
      pictures,
      shelf: shelfOf(catalog),
    };
  });

export type ProDownload =
  | { ok: true; url: string; preview: string; filename: string }
  /** `gone`: it isn't in Pro any more. `locked`: this person doesn't have Pro. */
  | { ok: false; why: "gone" | "locked" };

/** The clear picture and the full file of one design, for someone who has Pro. */
export const openProDesign = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ id: itemId }))
  .handler(async ({ context, data }): Promise<ProDownload> => {
    const { checkedCatalog, fileLink, viewerAccess } = await server();
    const found = await checkedCatalog((catalog) => {
      const match = catalog && findItem(catalog, data.id);
      return match?.pack.published ? match : null;
    });
    if (!found) return { ok: false, why: "gone" };
    if (!(await viewerAccess(context.userId)).pro) return { ok: false, why: "locked" };
    return {
      ok: true,
      url: fileLink(data.id, "full", 30),
      preview: fileLink(data.id, "preview", 60),
      filename: downloadName(found.item),
    };
  });

/** Forgets the link between this account and Patreon. The membership itself is ended at Patreon. */
export const disconnectPatreon = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ ok: boolean }> => {
    const { proStore } = await server();
    const store = await proStore();
    const member = await store?.member(context.userId);
    if (!store || !member) return { ok: false };
    await store.forget(context.userId);
    if (member.gift || member.role) await store.saveMember({ ...newMember(context.userId, Date.now()), gift: member.gift, role: member.role });
    return { ok: true };
  });

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

async function adminStore(userId: string) {
  const { isAdmin, proStore } = await server();
  const admin = await isAdmin(userId).catch((error: unknown) => {
    // Otherwise only the browser would ever see it.
    console.error("[pro] admin check", error);
    throw error;
  });
  if (!admin) throw new ForbiddenError();
  const store = await proStore();
  if (!store) {
    console.error("[pro] no storage");
    throw new Error("Pro storage is not available here.");
  }
  return store;
}

export type ProAdmin = {
  catalog: ProCatalog;
  /** Clear small pictures by design id. */
  pictures: Record<string, string>;
  freeId: string | null;
  /** The two keys are set on the Worker. */
  keysSet: boolean;
  /** The site's own Patreon page is connected. */
  connected: boolean;
  /** Patreon sends a message at once when something changes. Otherwise once a day. */
  messages: boolean;
  lastCheck: number | null;
  members: number;
};

export const getProAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ProAdmin> => {
    const store = await adminStore(context.userId);
    const { fileLink, holdCatalog, patreonApp } = await server();
    const [catalog, owner, lastCheck, members, app] = await Promise.all([
      store.catalog(),
      store.owner(),
      store.lastCheck(),
      store.members(),
      patreonApp(),
    ]);
    holdCatalog(catalog);
    const now = Date.now();
    return {
      catalog,
      pictures: Object.fromEntries(
        catalog.packs.flatMap((pack) => pack.items.map((item) => [item.id, fileLink(item.id, "card", 120)])),
      ),
      freeId: weeklyItem(catalog, now)?.id ?? null,
      keysSet: app !== null,
      connected: owner !== null,
      messages: Boolean(owner?.webhookSecret),
      lastCheck,
      // Admins and moderators have it with their role, which says nothing about how Pro is doing.
      members: members.filter((member) => proAccess({ ...member, role: null }, now).pro).length,
    };
  });

/** Stores the small, marked picture of a design that has none, or one drawn the old way. */
export const markProItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((form: unknown) => {
    const id = form instanceof FormData ? form.get("id") : null;
    const marked = form instanceof FormData ? form.get("marked") : null;
    if (typeof id !== "string" || !ITEM_ID.test(id) || !(marked instanceof Blob) || marked.size > 2 * 1024 * 1024) throw new Error("bad picture");
    return { id, marked, mark: Number(form instanceof FormData ? form.get("mark") : 0) || 0 };
  })
  .handler(async ({ context, data }): Promise<{ ok: boolean }> => {
    const store = await adminStore(context.userId);
    const { markItem } = await import("./pro-gallery.server");
    return { ok: await markItem(store, data.id, await data.marked.arrayBuffer(), data.mark) };
  });

export type ProPreview = { page: ProPageData; files: Record<string, Extract<ProDownload, { ok: true }> & { card: string }> };

/**
 * The Pro page with the packs as they are now, open or not, for the admin
 * alone. Null for anyone else, and when there is nothing to show yet.
 */
export const getProPreview = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .handler(async ({ context }): Promise<ProPreview | null> => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", PRIVATE_DOCUMENT_CACHE);
    const { fileLink, isAdmin, proStore } = await server();
    if (!context.userId || !(await isAdmin(context.userId))) return null;
    const catalog = await (await proStore())?.catalog();
    const page = catalog ? proPageData({ ...catalog, open: true }, Date.now()) : null;
    if (!catalog || !page) return null;
    const links = (id: string) => ({ card: fileLink(id, "card", 120), preview: fileLink(id, "preview", 120), full: fileLink(id, "full", 120) });
    return {
      page: { ...page, free: { ...page.free, links: links(page.free.id) } },
      files: Object.fromEntries(
        catalog.packs.flatMap((pack) =>
          pack.items.map((item) => {
            const { card, preview, full } = links(item.id);
            return [item.id, { ok: true as const, card, preview, url: full, filename: downloadName(item) }];
          }),
        ),
      ),
    };
  });

const change = async (userId: string, edit: (catalog: ProCatalog) => ProCatalog): Promise<{ ok: true }> => {
  const store = await adminStore(userId);
  const { settle } = await import("./pro-gallery.server");
  await settle(store, await store.changeCatalog(edit));
  return { ok: true };
};

export const saveProSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      open: z.boolean().optional(),
      joinUrl: z.string().max(300).optional(),
      price: z.string().trim().min(2).max(40).optional(),
      earlyDays: z.number().int().min(1).max(30).optional(),
      earlyAll: z.boolean().optional(),
      proTierIds: z.array(z.string().max(40)).max(20).optional(),
    }),
  )
  .handler(async ({ context, data }): Promise<{ ok: boolean; message?: string }> => {
    if (data.joinUrl && !safeJoinUrl(data.joinUrl)) {
      return { ok: false, message: "That isn't a Patreon address. It starts with https://www.patreon.com/" };
    }
    return change(context.userId, (catalog) => ({
      ...catalog,
      ...(data.open === undefined ? {} : { open: data.open }),
      ...(data.joinUrl === undefined ? {} : { joinUrl: safeJoinUrl(data.joinUrl) }),
      ...(data.price === undefined ? {} : { price: data.price }),
      ...(data.earlyDays === undefined ? {} : { earlyDays: data.earlyDays }),
      ...(data.earlyAll === undefined ? {} : { earlyAll: data.earlyAll }),
      ...(data.proTierIds === undefined
        ? {}
        : { proTierIds: data.proTierIds.filter((id) => catalog.tiers.some((tier) => tier.id === id)) }),
    }));
  });

const packId = z.string().regex(/^[a-z0-9]{8,32}$/);

export const saveProPack = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      id: packId,
      title: z.string().trim().min(1).max(60).optional(),
      about: z.string().trim().max(200).optional(),
      published: z.boolean().optional(),
    }),
  )
  .handler(async ({ context, data }) =>
    change(context.userId, (catalog) => {
      const existing = catalog.packs.find((pack) => pack.id === data.id);
      // Only what was sent changes, so a new name and the "Switched on" box can't undo each other.
      const sent = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
      const pack: ProPack = { id: data.id, title: "New pack", about: "", published: false, createdAt: Date.now(), items: [], ...existing, ...sent };
      return { ...catalog, packs: [...catalog.packs.filter((entry) => entry.id !== data.id), typed(pack, data)] };
    }),
  );

export const renameProItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: itemId, title: z.string().trim().min(1).max(80) }))
  .handler(async ({ context, data }) =>
    change(context.userId, (catalog) => ({
      ...catalog,
      packs: catalog.packs.map((pack) =>
        pack.items.some((item) => item.id === data.id)
          ? typed({ ...pack, items: pack.items.map((item) => (item.id === data.id ? { ...item, title: data.title, named: true } : item)) }, { item: data.id })
          : pack,
      ),
    })),
  );

/**
 * OpenAI writes a pack's name, its line and the names of designs still called
 * after their file. They are saved as soon as they arrive, so leaving the page
 * never loses them, and the words they replace are kept to go back to.
 */
export const writeProNames = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      id: packId,
      /** Small pictures the admin's browser made, by design id. */
      pictures: z.record(itemId, z.string().startsWith("data:image/jpeg;base64,").max(200_000)),
      /** Shown before and not wanted. */
      not: z.array(z.string().max(60)).max(10),
    }),
  )
  .handler(async ({ context, data }): Promise<Written> => {
    const store = await adminStore(context.userId);
    const { packs } = await store.catalog();
    const found = packs.find((entry) => entry.id === data.id);
    // A second round looks at it as the first did, and names the same designs again.
    const pack = found && inOwnWords(found);
    const shown = toShow(pack?.items ?? []).flatMap((item) => (data.pictures[item.id] ? [{ item, picture: data.pictures[item.id]! }] : []));
    if (!pack || shown.length === 0) return { ok: false, message: "Add a design first, so there is something to describe." };
    const taken = packs.filter((entry) => entry.id !== pack.id && entry.title !== "New pack").map((entry) => entry.title);
    const { nameDesigns } = await import("./pro-naming.server");
    const notAgain = found.before ? [found.title, ...data.not] : data.not;
    const work = (async (): Promise<Written> => {
      const written = await nameDesigns({ pack, shown, taken: [...taken, ...notAgain] });
      if (written.ok) await store.changeCatalog((catalog) => withNames(catalog, data.id, written.names));
      return written;
    })();
    // It finishes and saves even when the admin closes the page while it writes.
    await (await server()).inBackground(work);
    return work;
  });

/** Puts the admin's own words back after OpenAI's. */
export const putBackProNames = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: packId }))
  .handler(async ({ context, data }) => change(context.userId, (catalog) => withOwnWords(catalog, data.id)));

/** Takes a design out of Pro: back to the free gallery if it came from there, deleted otherwise. */
export const removeProItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: itemId }))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const store = await adminStore(context.userId);
    const { takeOut } = await import("./pro-gallery.server");
    const found = findItem(await store.catalog(), data.id);
    if (found) await takeOut(store, found.item);
    return { ok: true };
  });

/** Which wallpapers are Pro and the packs to choose from, for the switch in the wallpaper list. */
export type ProPicks = {
  /** Visitors have the Pro page now, so members can have something first. */
  open: boolean;
  earlyDays: number;
  /** New uploads start as early access. */
  earlyAll: boolean;
  packs: Array<{ id: string; title: string; published: boolean }>;
  /** By wallpaper id. */
  picked: Record<string, { itemId: string; pack: string; moved: boolean; opensAt: number | null }>;
};

export const getProPicks = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ProPicks> => {
    const catalog = await (await adminStore(context.userId)).catalog();
    return {
      open: isShowing(catalog),
      earlyDays: catalog.earlyDays ?? EARLY_DAYS,
      earlyAll: catalog.earlyAll ?? true,
      packs: catalog.packs
        .filter((pack) => pack.id !== EARLY_PACK)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(({ id, title, published }) => ({ id, title, published })),
      picked: Object.fromEntries(
        catalog.packs.flatMap((pack) =>
          pack.items.flatMap(({ id, from, opensAt }) =>
            from ? [[from.wallpaperId, { itemId: id, pack: pack.title, moved: from.moved, opensAt: opensAt ?? null }] as const] : [],
          ),
        ),
      ),
    };
  });

/** Where the switch finds a wallpaper's full file, or why this one can't be Pro. */
export const getProCandidate = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ wallpaperId: z.string().max(64) }))
  .handler(async ({ context, data }): Promise<{ ok: true; title: string; original: string } | { ok: false; message: string }> => {
    await adminStore(context.userId);
    const { candidate } = await import("./pro-gallery.server");
    const found = await candidate(data.wallpaperId, context.userId);
    return typeof found === "string" ? { ok: false, message: found } : { ok: true, title: found.title, original: found.original };
  });

/** Picks this week's free design. Null goes back to taking turns. */
export const setWeeklyFree = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: itemId.nullable() }))
  .handler(async ({ context, data }) =>
    change(context.userId, (catalog) => ({
      ...catalog,
      weekly: data.id ? { week: weekNumber(Date.now()), itemId: data.id } : null,
    })),
  );

export type ProPerson = { userId: string; until: number | null; gift: boolean; /** Pro comes with this role. */ role: StaffRole | null; /** Pays on Patreon. */ paid: boolean };

const personOf = (member: ProMember, now: number): ProPerson | null => {
  const access = proAccess(member, now);
  return access.pro ? { userId: member.userId, until: access.until, gift: member.gift, role: member.role ?? null, paid: paidAccess(member, now).pro } : null;
};

/** Who has Pro now, for the Users page. */
export const listProMembers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ people: ProPerson[] }> => {
    const store = await adminStore(context.userId);
    const now = Date.now();
    return {
      people: (await store.members()).flatMap((member) => personOf(member, now) ?? []),
    };
  });

/** Switches Pro on for someone without a payment, or takes that back. A paid membership is never touched. */
export const giftPro = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ userId: z.string().regex(/^[\w-]{1,128}$/), on: z.boolean() }))
  .handler(async ({ context, data }): Promise<{ ok: true; person: ProPerson | null }> => {
    const store = await adminStore(context.userId);
    const now = Date.now();
    const member = { ...((await store.member(data.userId)) ?? newMember(data.userId, now)), gift: data.on };
    if (!data.on && !member.patreonId && !member.role) await store.forget(data.userId);
    else await store.saveMember(member);
    return { ok: true, person: personOf(member, now) };
  });
