/**
 * MrWallpaper Pro: packs, the free design of the week and what visitors see.
 *
 * Plain rules only, no storage and no network, and no `@/` imports, so the same
 * file runs in the browser, on the server and under `node --test`.
 */

import { inferDeviceType } from "../device.ts";
import { strongWords } from "./strong-words.ts";

export type ProItem = {
  id: string;
  title: string;
  /** Someone chose this title. Without it, the title is only the name of the file. */
  named?: boolean;
  width: number;
  height: number;
  bytes: number;
  mime: string;
  /** A tiny picture that is blurred in the file itself, so nothing on the page can sharpen it. */
  blur: string;
  /** Address of the small, marked picture anyone may see. */
  marked?: string;
  /** The way that picture was drawn, as MARK_VERSION. An older one is drawn again. */
  mark?: number;
  addedAt: number;
  /** Set when the design was a wallpaper in the free gallery, with all it takes to put it back. */
  from?: ProOrigin;
  /** Early access: on this day it goes to the free gallery by itself. */
  opensAt?: number;
  /** Early access: what its own page says until then. */
  page?: { about: string; alt: string; seoTitle: string; keyword: string; device: string; category: { id: string; name: string; slug: string } };
};

export type ProOrigin = {
  wallpaperId: string;
  /** Its page in the gallery, which leads to the design here once it has moved. */
  path: string;
  /** Its files in the public bucket. */
  files: string[];
  /**
   * False until Pro is open and the pack is on: it stays free in the gallery till then.
   * Always false for early access, whose files wait in the public bucket under
   * addresses nobody is given, so that opening it copies nothing.
   */
  moved: boolean;
};

export type ProPack = {
  id: string;
  title: string;
  about: string;
  published: boolean;
  createdAt: number;
  items: ProItem[];
  /** The admin's own words from before OpenAI renamed it, so they can be put back. Names of designs by id. */
  before?: { title: string; about: string; designs: Record<string, string> };
};

export type ProTier = { id: string; title: string; amountCents: number };

export type ProCatalog = {
  version: 1;
  /** Off: no Pro page, no locked designs, nothing in the gallery. */
  open: boolean;
  /** Where "Join on Patreon" goes. */
  joinUrl: string;
  /** As shown to visitors, for example "$3 a month". */
  price: string;
  /** The Patreon page this site belongs to. Memberships of any other page are ignored. */
  campaignId: string | null;
  tiers: ProTier[];
  /** Tiers that unlock Pro. Empty: any paid tier does. */
  proTierIds: string[];
  /** The admin's pick for one week. Any other week falls back to a rotation. */
  weekly: { week: number; itemId: string } | null;
  packs: ProPack[];
  /** How many days members have a new early access wallpaper to themselves. */
  earlyDays?: number;
  /** Every new upload starts as early access. On unless the admin says otherwise. */
  earlyAll?: boolean;
  /** Early ones that just opened. Their pages lean on this until every copy of the gallery has them. */
  opened?: Array<ProItem & { openedAt: number }>;
};

/** The one pack the site keeps itself: wallpapers that open to everyone in a few days. */
export const EARLY_PACK = "early";
export const EARLY_DAYS = 3;
/** Early designs on the Pro page before "Show more". With a few hundred uploads a week there are well over a hundred. */
export const EARLY_SHOWN = 10;
export const EARLY_MORE = 30;

export function emptyEarlyPack(): ProPack {
  return {
    id: EARLY_PACK,
    title: "Early access",
    about: "New free wallpapers, for members first. Each one opens to everyone on its day. The packs below stay with members.",
    published: true,
    createdAt: 0,
    items: [],
  };
}

/** Different wallpapers a free account may download in a day once Pro is open. */
export const FREE_A_DAY = 10;

export const EMPTY_CATALOG: ProCatalog = {
  version: 1,
  open: false,
  joinUrl: "",
  price: "$3 a month",
  campaignId: null,
  tiers: [],
  proTierIds: [],
  weekly: null,
  packs: [],
};

const DAY = 24 * 60 * 60_000;
const WEEK = 7 * DAY;
/** Weeks turn over on Monday at midnight in Nepal, like the Wallpaper of the Day does each night. */
const NEPAL = (5 * 60 + 45) * 60_000;
const FIRST_MONDAY = 4 * DAY;

export function weekNumber(now: number): number {
  return Math.floor((now + NEPAL - FIRST_MONDAY) / WEEK);
}

export function weekStart(week: number): number {
  return week * WEEK + FIRST_MONDAY - NEPAL;
}

export function publishedPacks(catalog: ProCatalog): ProPack[] {
  return catalog.packs
    .filter((pack) => pack.published && pack.items.length > 0)
    // Early access leads: it is the part that changes every few days.
    .sort((a, b) => Number(b.id === EARLY_PACK) - Number(a.id === EARLY_PACK) || b.createdAt - a.createdAt);
}

/** True while visitors have a Pro page: it is open and there is something in it. */
export function isShowing(catalog: ProCatalog): boolean {
  return catalog.open && publishedPacks(catalog).some((pack) => pack.items.some((item) => item.opensAt === undefined));
}

/** When a wallpaper uploaded now opens to everyone. On the hour, so a batch opens in one go and wakes the database once. */
export function earlyUntil(catalog: ProCatalog, now: number): number {
  const hour = 60 * 60_000;
  return Math.ceil((now + (catalog.earlyDays ?? EARLY_DAYS) * DAY) / hour) * hour;
}

/** The newest first. */
export function earlyItems(catalog: ProCatalog): ProItem[] {
  return [...(catalog.packs.find((pack) => pack.id === EARLY_PACK)?.items ?? [])].sort((a, b) => b.addedAt - a.addedAt);
}

/** As visitors meet them: the newest first, and ones with a swear word after all the others. */
export function earlyForVisitors(catalog: ProCatalog): ProItem[] {
  const strong = (item: ProItem) => Number(strongWords(item.title, item.page?.alt ?? "", item.page?.keyword ?? ""));
  return earlyItems(catalog).sort((a, b) => strong(a) - strong(b));
}

export function findItem(catalog: ProCatalog, id: string): { pack: ProPack; item: ProItem } | null {
  for (const pack of catalog.packs) {
    const item = pack.items.find((entry) => entry.id === id);
    if (item) return { pack, item };
  }
  return null;
}

/**
 * This week's free design: the admin's pick, or else the next one in turn.
 * Designs added during the week wait for the next one, so a new pack never
 * swaps the free design under someone who is looking at it.
 */
export function weeklyItem(catalog: ProCatalog, now: number): ProItem | null {
  // Early ones are free for everyone soon enough.
  const items = publishedPacks(catalog).flatMap((pack) => pack.items).filter((item) => item.opensAt === undefined);
  if (items.length === 0) return null;
  const week = weekNumber(now);
  if (catalog.weekly?.week === week) {
    const picked = items.find((item) => item.id === catalog.weekly!.itemId);
    if (picked) return picked;
  }
  const inTurn = [...items].sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1));
  const settled = inTurn.filter((item) => item.addedAt < weekStart(week));
  const pool = settled.length > 0 ? settled : inTurn;
  return pool[week % pool.length] ?? null;
}

/** What a page may show about a design to someone without Pro. */
export type ProPeek = { id: string; title: string; width: number; height: number; blur: string; marked: string | null; opensAt: number | null; /** Its own page, for early access. Everyone finds it there from that day. */ path: string | null };
export type ProFree = ProPeek & {
  bytes: number;
  filename: string;
  endsAt: number;
  /** Only in the admin's preview: while Pro is closed, its files need signed links. */
  links?: Record<"card" | "preview" | "full", string>;
};

const peek = (item: ProItem): ProPeek => ({
  id: item.id,
  title: item.title,
  width: item.width,
  height: item.height,
  blur: item.blur,
  marked: item.marked ?? null,
  opensAt: item.opensAt ?? null,
  path: (item.opensAt !== undefined && item.page && item.from?.path) || null,
});

/** What the sheet over a locked design says about joining. */
export type ProOffer = { price: string; joinUrl: string };

/** `pack` is the name of the pack a design is in. */
export type ProTeasers = ProOffer & { free: ProFree & { pack: string }; locked: Array<ProPeek & { pack: string }> };

function freeDesign(catalog: ProCatalog, now: number): ProFree | null {
  const item = weeklyItem(catalog, now);
  return item && { ...peek(item), bytes: item.bytes, filename: downloadName(item), endsAt: weekStart(weekNumber(now) + 1) };
}

/** The few Pro designs mixed into the free gallery. Null when there is nothing to show. */
export function proTeasers(catalog: ProCatalog | null, now: number, limit = 3): ProTeasers | null {
  if (!catalog?.open) return null;
  const free = freeDesign(catalog, now);
  if (!free) return null;
  const packName = (id: string) => findItem(catalog, id)!.pack.title;
  // Tall ones only: the gallery's tiles are phone shaped.
  const fits = (item: ProItem) => item.id !== free.id && item.height > item.width;
  const early = earlyForVisitors(catalog).filter(fits);
  const packs = publishedPacks(catalog)
    .filter((pack) => pack.id !== EARLY_PACK)
    .flatMap((pack) => pack.items)
    .filter(fits);
  // In turns, so a day of uploads doesn't push the packs out of sight.
  const locked = Array.from({ length: limit }, (_, index) => [early[index], packs[index]])
    .flat()
    .filter((item) => item !== undefined)
    .slice(0, limit)
    .map((item) => ({ ...peek(item), pack: packName(item.id) }));
  return { price: catalog.price, joinUrl: safeJoinUrl(catalog.joinUrl), free: { ...free, pack: packName(free.id) }, locked };
}

export type ProPageData = ProOffer & {
  free: ProFree;
  earlyDays: number;
  /** `total` counts the designs beyond the ones sent along. */
  packs: Array<{ id: string; title: string; about: string; items: ProPeek[]; total: number }>;
};

export function proPageData(catalog: ProCatalog | null, now: number): ProPageData | null {
  if (!catalog?.open) return null;
  const free = freeDesign(catalog, now);
  if (!free) return null;
  return {
    price: catalog.price,
    joinUrl: safeJoinUrl(catalog.joinUrl),
    free,
    earlyDays: catalog.earlyDays ?? EARLY_DAYS,
    packs: publishedPacks(catalog).map((pack) => ({
      id: pack.id,
      title: pack.title,
      about: pack.about,
      items: (pack.id === EARLY_PACK ? earlyForVisitors(catalog).slice(0, EARLY_SHOWN) : pack.items).map(peek),
      total: pack.items.length,
    })),
  };
}

/** The next early ones after those a page already shows. */
export function moreEarly(catalog: ProCatalog | null, from: number): ProPeek[] {
  return catalog?.open ? earlyForVisitors(catalog).slice(from, from + EARLY_MORE).map(peek) : [];
}

/** One design for a link that leads straight to it. `free`: it has opened to everyone, and this is its page. */
export type OneDesign = { item: ProPeek; pack: string } | { free: { title: string; path: string } } | null;

export function onePeek(catalog: ProCatalog | null, id: string): OneDesign {
  const found = catalog?.open ? findItem(catalog, id) : null;
  if (found?.pack.published) return { item: peek(found.item), pack: found.pack.title };
  const opened = catalog?.opened?.find((item) => item.id === id);
  return opened?.from ? { free: { title: opened.title, path: opened.from.path } } : null;
}

/** A wallpaper's own page while only members have it: what Google and a shared link find. */
export type EarlyPage = ProPeek & ProOffer & {
  /** "pro": a design of a pack, which never opens to everyone. Search engines are kept out of those. */
  kind: "early" | "pro";
  pack: string;
  path: string;
  about: string;
  alt: string;
  seoTitle: string;
  keyword: string;
  device: string;
  category: { id: string; name: string; slug: string } | null;
  bytes: number;
  mime: string;
  addedAt: number;
  /** Everyone has it by now, and the gallery will show it any moment. */
  opening: boolean;
  /** This is the free design of the week. */
  free: ProFree | null;
  /** One of the others is. */
  freeOther: ProFree | null;
  /** The rest of its pack. */
  others: Array<ProPeek & { pack: string }>;
};

/** Early wallpapers that have a page. Just opened ones count, so no page is ever missing in between. */
export function earlyPages(catalog: ProCatalog | null): EarlyPage[] {
  if (!catalog) return [];
  const waiting = isShowing(catalog) ? earlyItems(catalog) : [];
  const offer = { price: catalog.price, joinUrl: safeJoinUrl(catalog.joinUrl), pack: emptyEarlyPack().title };
  return [...waiting, ...(catalog.opened ?? [])].flatMap((item) =>
    item.page && item.from && item.opensAt !== undefined
      ? [{ ...peek(item), ...item.page, ...offer, kind: "early" as const, path: item.from.path, bytes: item.bytes, mime: item.mime, addedAt: item.addedAt, opening: "openedAt" in item, free: null, freeOther: null, others: [] }]
      : [],
  );
}

/** The page of a design in a pack, by its id. */
export function packPage(catalog: ProCatalog | null, id: string, now: number): EarlyPage | null {
  if (!catalog?.open) return null;
  const pack = publishedPacks(catalog).find((entry) => entry.id !== EARLY_PACK && entry.items.some((item) => item.id === id));
  const item = pack?.items.find((entry) => entry.id === id);
  if (!pack || !item) return null;
  const free = freeDesign(catalog, now);
  return {
    ...peek(item),
    kind: "pro",
    price: catalog.price,
    joinUrl: safeJoinUrl(catalog.joinUrl),
    pack: pack.title,
    path: `/wallpaper/${id}`,
    about: pack.about,
    alt: item.title,
    seoTitle: "",
    keyword: "",
    device: inferDeviceType(item.width, item.height),
    category: null,
    bytes: item.bytes,
    mime: item.mime,
    addedAt: item.addedAt,
    opening: false,
    free: free?.id === id ? free : null,
    freeOther: free && free.id !== id && pack.items.some((entry) => entry.id === free.id) ? free : null,
    others: pack.items.filter((entry) => entry !== item).map((entry) => ({ ...peek(entry), pack: pack.title })),
  };
}

/** Only ever an https address on patreon.com, whatever was stored. */
export function safeJoinUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return host === "patreon.com" || host === "www.patreon.com" ? url.href : "";
  } catch {
    return "";
  }
}

export function priceLabel(cents: number): string {
  const dollars = cents / 100;
  return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)} a month`;
}

export const ITEM_ID = /^[a-z0-9]{12,32}$/;
const BLUR = /^data:image\/(?:jpeg|webp|png);base64,[A-Za-z0-9+/]{40,6000}={0,2}$/;

export function validBlur(value: string): boolean {
  return BLUR.test(value);
}

export function fileExtension(mime: string): "jpg" | "png" | "webp" {
  return mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
}

/** "Violet Dunes" as a PNG -> "violet-dunes-mrwallpaper-pro.png". */
export function downloadName(item: Pick<ProItem, "title" | "mime">): string {
  const stem = item.title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${stem ? `${stem}-` : ""}mrwallpaper-pro.${fileExtension(item.mime)}`;
}

/** The kind of picture a file really is, from its first bytes. */
export function sniffImage(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const at = (index: number) => bytes[index];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return "image/png";
  const text = String.fromCharCode(...bytes.subarray(0, 12));
  return text.startsWith("RIFF") && text.slice(8) === "WEBP" ? "image/webp" : null;
}
