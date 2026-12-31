import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  downloadName,
  findItem,
  ITEM_ID,
  proPageData,
  proTeasers,
  safeJoinUrl,
  weekNumber,
  weeklyItem,
  type ProCatalog,
  type ProPack,
  type ProPageData,
  type ProTeasers,
} from "@/lib/pro/catalog";
import { newMember, proAccess } from "@/lib/pro/member";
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
  const { visitorCatalog } = await server();
  return proPageData(await visitorCatalog(), Date.now());
});

export type MyPro = {
  signedIn: boolean;
  connected: boolean;
  pro: boolean;
  /** Cancelled, and Pro stays until then. */
  until: number | null;
  declined: boolean;
  gift: boolean;
  /** Clear pictures of the locked designs, for someone who has Pro. */
  pictures: Record<string, string>;
};

const NOBODY: MyPro = { signedIn: false, connected: false, pro: false, until: null, declined: false, gift: false, pictures: {} };

export const getMyPro = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .handler(async ({ context }): Promise<MyPro> => {
    if (!context.userId) return NOBODY;
    const { fileLink, viewerAccess, visitorCatalog } = await server();
    const { member, pro, until } = await viewerAccess(context.userId);
    const pictures: MyPro["pictures"] = {};
    if (pro) {
      for (const pack of (await visitorCatalog())?.packs ?? []) {
        if (pack.published) for (const item of pack.items) pictures[item.id] = fileLink(item.id, "card", 60);
      }
    }
    return {
      signedIn: true,
      connected: Boolean(member?.patreonId),
      pro,
      until,
      declined: !pro && member?.status === "declined",
      gift: member?.gift ?? false,
      pictures,
    };
  });

export type ProDownload = { ok: true; url: string; preview: string; filename: string } | { ok: false };

/** The clear picture and the full file of one design, for someone who has Pro. */
export const openProDesign = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ id: itemId }))
  .handler(async ({ context, data }): Promise<ProDownload> => {
    const { fileLink, viewerAccess, visitorCatalog } = await server();
    const catalog = await visitorCatalog();
    const found = catalog && findItem(catalog, data.id);
    if (!found?.pack.published || !(await viewerAccess(context.userId)).pro) return { ok: false };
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
    if (member.gift) await store.saveMember({ ...newMember(context.userId, Date.now()), gift: true });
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
      members: members.filter((member) => proAccess(member, now).pro).length,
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
      title: z.string().trim().min(1).max(60),
      about: z.string().trim().max(200),
      published: z.boolean(),
    }),
  )
  .handler(async ({ context, data }) =>
    change(context.userId, (catalog) => {
      const existing = catalog.packs.find((pack) => pack.id === data.id);
      const pack: ProPack = { createdAt: Date.now(), items: [], ...existing, ...data };
      return { ...catalog, packs: [...catalog.packs.filter((entry) => entry.id !== data.id), pack] };
    }),
  );

export const renameProItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: itemId, title: z.string().trim().min(1).max(80) }))
  .handler(async ({ context, data }) =>
    change(context.userId, (catalog) => ({
      ...catalog,
      packs: catalog.packs.map((pack) => ({
        ...pack,
        items: pack.items.map((item) => (item.id === data.id ? { ...item, title: data.title } : item)),
      })),
    })),
  );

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
  open: boolean;
  packs: Array<{ id: string; title: string; published: boolean }>;
  /** By wallpaper id. */
  picked: Record<string, { itemId: string; pack: string; moved: boolean }>;
};

export const getProPicks = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ProPicks> => {
    const catalog = await (await adminStore(context.userId)).catalog();
    return {
      open: catalog.open,
      packs: [...catalog.packs]
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(({ id, title, published }) => ({ id, title, published })),
      picked: Object.fromEntries(
        catalog.packs.flatMap((pack) =>
          pack.items.flatMap(({ id, from }) =>
            from ? [[from.wallpaperId, { itemId: id, pack: pack.title, moved: from.moved }] as const] : [],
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

export type ProPerson = { userId: string; until: number | null; gift: boolean };

/** Who has Pro now, for the Users page. */
export const listProMembers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ people: ProPerson[] }> => {
    const store = await adminStore(context.userId);
    const now = Date.now();
    return {
      people: (await store.members()).flatMap((member) => {
        const access = proAccess(member, now);
        return access.pro ? [{ userId: member.userId, until: access.until, gift: member.gift }] : [];
      }),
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
    if (!data.on && !member.patreonId) await store.forget(data.userId);
    else await store.saveMember(member);
    const access = proAccess(member, now);
    return { ok: true, person: access.pro ? { userId: data.userId, until: access.until, gift: data.on } : null };
  });

/* TEST COPY ONLY: what a made-up person would see. Never ship. */
const demoMode = z.enum(["visitor", "signedin", "member", "cancelled", "declined"]);
export type DemoMode = z.infer<typeof demoMode>;

export const demoMyPro = createServerFn({ method: "GET" })
  .validator(z.object({ mode: demoMode }))
  .handler(async ({ data }): Promise<MyPro> => {
    if (data.mode === "visitor") return NOBODY;
    const { fileLink, visitorCatalog } = await server();
    const pro = data.mode === "member" || data.mode === "cancelled";
    const items = pro ? ((await visitorCatalog())?.packs ?? []).flatMap((pack) => pack.items) : [];
    return {
      signedIn: true,
      connected: data.mode !== "signedin",
      pro,
      until: data.mode === "cancelled" ? Date.now() + 17 * 86_400_000 : null,
      declined: data.mode === "declined",
      gift: false,
      pictures: Object.fromEntries(items.map((item) => [item.id, fileLink(item.id, "card", 60)])),
    };
  });

export const demoOpen = createServerFn({ method: "GET" })
  .validator(z.object({ id: itemId }))
  .handler(async ({ data }): Promise<ProDownload> => {
    const { fileLink, visitorCatalog } = await server();
    const found = findItem((await visitorCatalog())!, data.id);
    if (!found) return { ok: false };
    return { ok: true, url: fileLink(data.id, "full", 30), preview: fileLink(data.id, "preview", 60), filename: downloadName(found.item) };
  });
