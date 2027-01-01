import { inferDeviceType, parseDeviceType } from "../device.ts";
import type { WallpaperCard } from "../types.ts";
import { earlyItems, EARLY_PACK, publishedPacks, type ProCatalog, type ProItem } from "./catalog.ts";

/**
 * Early access and Pro wallpapers as ordinary ones, for someone who has Pro:
 * which there are, what a search finds among them and where they sit between
 * the free wallpapers.
 *
 * The gallery's own lists stay the same for everyone and stay in every shared
 * copy of a page. These are added in the member's browser, from one answer that
 * only they get.
 */

export type ShelfCard = {
  /** The Pro design. */
  design: string;
  /** What boards and downloads call it: the wallpaper's own id for early access. */
  id: string;
  /** The last part of its address under /wallpaper/. */
  slug: string;
  title: string;
  width: number;
  height: number;
  device: string;
  category: { id: string; name: string; slug: string } | null;
  alt: string;
  kind: "early" | "pro";
  /** Everything a search may find it by. */
  words: string;
};

/** A design of a pack has no row in the gallery. This marks its id as one of Pro's. */
export const PRO_ID = "pro-";
export const proDesignId = (id: string): string | null => (id.startsWith(PRO_ID) ? id.slice(PRO_ID.length) : null);

/** The most of one kind that are sent along. The Pro page has the rest. */
export const SHELF_MOST = 1_000;
/**
 * How many join each page of 24, and where: below what is on the screen first,
 * so nothing moves under the eye when they come in after the page. Places that
 * a visitor sees taken by a locked one are the exception.
 */
export const SHELF_SHARE = 6;
export const SHELF_PLACES = [12, 15, 18, 21, 24, 27];

const SMALL = new Set(["a", "an", "and", "the", "of", "on", "in", "with", "for", "to", "by", "at", "is", "its", "his", "her", "over", "into", "from"]);
/** What people add to any search here, and what is true of everything. */
const SAID_OF_ALL = new Set(["wallpaper", "wallpapers", "background", "backgrounds", "hd", "4k", "phone", "iphone", "android", "screen", "lock", "home", "free", "pro"]);

const split = (text: string): string[] =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const one = (word: string): string => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word);

function cardOf(item: ProItem, pack: string): ShelfCard {
  const early = item.opensAt !== undefined && item.page !== undefined && item.from !== undefined;
  const text = [item.title, pack === EARLY_PACK ? "" : pack, item.page?.category.name, item.page?.keyword, item.page?.alt, item.page?.about];
  return {
    design: item.id,
    id: early ? item.from!.wallpaperId : PRO_ID + item.id,
    slug: early ? item.from!.path.replace(/^\/wallpaper\//, "") : item.id,
    title: item.title,
    width: item.width,
    height: item.height,
    device: item.page?.device ?? inferDeviceType(item.width, item.height),
    category: item.page?.category ?? null,
    alt: item.page?.alt ?? item.title,
    kind: early ? "early" : "pro",
    words: [...new Set(split(text.filter(Boolean).join(" ")).filter((word) => !SMALL.has(word)).map(one))].join(" "),
  };
}

/** Every wallpaper a member has beyond the free ones, newest first, the packs' in turn with the early ones. */
export function shelfOf(catalog: ProCatalog | null): ShelfCard[] {
  if (!catalog?.open) return [];
  const early = earlyItems(catalog)
    .filter((item) => item.from?.path.startsWith("/wallpaper/") && item.page)
    .slice(0, SHELF_MOST)
    .map((item) => cardOf(item, EARLY_PACK));
  const packs = publishedPacks(catalog)
    .filter((pack) => pack.id !== EARLY_PACK)
    .flatMap((pack) => pack.items.map((item) => cardOf(item, pack.title)))
    .slice(0, SHELF_MOST);
  const shelf: ShelfCard[] = [];
  // One of a pack after every two early ones, so neither hides the other.
  for (let at = 0; at < Math.max(early.length, packs.length * 2); at += 2) {
    shelf.push(...early.slice(at, at + 2), ...packs.slice(at / 2, at / 2 + 1));
  }
  return shelf;
}

/** As the gallery's own cards, with the picture that this member may see. */
export function galleryCard(card: ShelfCard, picture: string): WallpaperCard {
  return {
    id: card.id,
    slug: card.slug,
    title: card.title,
    categoryId: card.category?.id ?? "",
    categoryName: card.category?.name ?? "",
    categorySlug: card.category?.slug ?? "",
    accessType: "premium",
    thumbnailUrl: picture,
    downloadCount: 0,
    favoriteCount: 0,
    isFavorite: false,
    isLive: false,
    deviceType: parseDeviceType(card.device),
    width: card.width,
    height: card.height,
    altText: card.alt,
    mine: card.kind,
  };
}

export type ShelfFilter = { q?: string; category?: string; device?: string; shape?: "landscape" | "portrait" };

export function onShelf(shelf: readonly ShelfCard[], { q, category, device, shape }: ShelfFilter): ShelfCard[] {
  const asked = q ? split(q).map(one) : [];
  const wanted = asked.filter((word) => !SMALL.has(word) && !SAID_OF_ALL.has(word));
  return shelf.filter((card) => {
    if (category && card.category?.slug !== category) return false;
    if (device && device !== "all" && card.device !== device && card.device !== "both") return false;
    if (shape && (card.width > card.height) !== (shape === "landscape")) return false;
    if (asked.length === 0) return true;
    // "iphone wallpaper" asks for nothing in particular.
    if (wanted.length === 0) return false;
    const words = card.words.split(" ");
    return wanted.every((word) => words.some((has) => has === word || (word.length > 2 && has.startsWith(word))));
  });
}

/**
 * Puts `mine` between `free` at the given places of the finished list, then
 * after every `every` of the free ones. Nothing before the first place moves.
 * What is left over goes to the end only when the free ones have run out.
 */
export function mix<T>(free: readonly T[], mine: readonly T[], { places, every = 3, rest = false }: { places: readonly number[]; every?: number; rest?: boolean }): T[] {
  const list: T[] = [];
  let used = 0;
  let next = 0;
  let last = -1;
  for (const entry of free) {
    while (used < mine.length && (next < places.length ? list.length === places[next] : list.length - last > every)) {
      last = list.length;
      list.push(mine[used]!);
      used += 1;
      next += 1;
    }
    list.push(entry);
  }
  // The last place may be right after the last free one.
  if (!rest && used < mine.length && list.length === places[next]) list.push(mine[used]!);
  if (rest) list.push(...mine.slice(used));
  return list;
}

/** Teasers first, in the order of their places, so a member sees the same designs where a visitor sees locked ones. */
export function startingWith(shelf: readonly ShelfCard[], first: readonly string[]): ShelfCard[] {
  const lead = first.flatMap((design) => shelf.find((card) => card.design === design) ?? []);
  return [...lead, ...shelf.filter((card) => !lead.includes(card))];
}

/** One page's share of them, in a list that is cut into pages. The last page takes what is left. */
export function shareOf<T>(mine: readonly T[], page: number, last: boolean): T[] {
  const from = (Math.max(1, page) - 1) * SHELF_SHARE;
  return mine.slice(from, last ? undefined : from + SHELF_SHARE);
}
