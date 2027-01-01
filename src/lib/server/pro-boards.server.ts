import { earlyItems, EARLY_PACK, publishedPacks, safeJoinUrl, type ProItem } from "@/lib/pro/catalog";
import { galleryCard, PRO_ID, proDesignId, shelfOf } from "@/lib/pro/shelf";
import type { SavedDesigns } from "@/lib/pro/store";
import type { BoardItem } from "./boards";
import { fileLink, proStore, viewerAccess, visitorCatalog } from "./pro.server";

/**
 * Early access and Pro wallpapers on someone's boards. Early ones are kept with
 * every other saved wallpaper and simply stay there when they open. Designs of
 * a pack are kept beside the membership. Both show clear to someone with Pro
 * and locked when Pro has ended.
 */

export type Held = {
  pro: boolean;
  /** Wallpapers that only members have for now. */
  earlyIds: string[];
  /** Ids of the pack designs on a board, as boards call them. */
  onBoard: (boardId: string) => string[];
  mayAdd: (id: string) => boolean;
  /** The small picture of one of these, or null when it is none of them. */
  cover: (id: string) => string | null;
  item: (id: string) => BoardItem | null;
  put: (boardId: string, design: string) => Promise<void>;
  take: (boardId: string, design: string) => Promise<void>;
};

const NOTHING: Held = {
  pro: false,
  earlyIds: [],
  onBoard: () => [],
  mayAdd: () => false,
  cover: () => null,
  item: () => null,
  put: async () => undefined,
  take: async () => undefined,
};

export async function heldFor(userId: string): Promise<Held> {
  try {
    const [catalog, store] = [await visitorCatalog(), await proStore()];
    if (!catalog?.open || !store) return NOTHING;
    const [{ pro }, first] = await Promise.all([viewerAccess(userId), store.saved(userId)]);
    let saved: SavedDesigns = first;
    const designs = new Map<string, { item: ProItem; pack: string }>();
    for (const item of earlyItems(catalog)) if (item.from) designs.set(item.from.wallpaperId, { item, pack: "Early access" });
    for (const pack of publishedPacks(catalog)) {
      if (pack.id !== EARLY_PACK) for (const item of pack.items) designs.set(PRO_ID + item.id, { item, pack: pack.title });
    }
    const cards = new Map(shelfOf(catalog).map((card) => [card.id, card]));
    const offer = { price: catalog.price, joinUrl: safeJoinUrl(catalog.joinUrl) };
    const picture = ({ item }: { item: ProItem }) => (pro ? fileLink(item.id, "card", 60, 60) : (item.marked ?? null));
    return {
      pro,
      earlyIds: [...designs.keys()].filter((id) => proDesignId(id) === null),
      onBoard: (boardId) => (saved[boardId] ?? []).map((design) => PRO_ID + design).filter((id) => designs.has(id)),
      mayAdd: (id) => pro && designs.has(id),
      cover: (id) => {
        const found = designs.get(id);
        return found ? picture(found) : null;
      },
      item: (id) => {
        const found = designs.get(id);
        const card = cards.get(id);
        if (!found || !card) return null;
        const { item, pack } = found;
        return {
          ...galleryCard(card, picture(found) ?? item.blur),
          contentType: "wallpaper",
          ...(pro
            ? {}
            : {
                locked: {
                  id: item.id,
                  title: item.title,
                  width: item.width,
                  height: item.height,
                  blur: item.blur,
                  marked: item.marked ?? null,
                  opensAt: item.opensAt ?? null,
                  path: item.from?.path ?? null,
                  pack,
                  ...offer,
                },
              }),
        };
      },
      put: async (boardId, design) => {
        saved = await store.changeSaved(userId, (now) => ({ ...now, [boardId]: [design, ...(now[boardId] ?? []).filter((entry) => entry !== design)] }));
      },
      take: async (boardId, design) => {
        saved = await store.changeSaved(userId, (now) => ({ ...now, [boardId]: (now[boardId] ?? []).filter((entry) => entry !== design) }));
      },
    };
  } catch (error) {
    // Boards work without Pro. They never fail because of it.
    console.error("[pro] boards", error);
    return NOTHING;
  }
}

/** A deleted board takes its list of designs with it. */
export async function forgetBoard(userId: string, boardId: string): Promise<void> {
  try {
    const store = await proStore();
    if (store && (await store.saved(userId))[boardId]) await store.changeSaved(userId, ({ [boardId]: _gone, ...rest }) => rest);
  } catch (error) {
    console.error("[pro] board designs", error);
  }
}
