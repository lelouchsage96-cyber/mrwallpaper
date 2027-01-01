// TEST COPY ONLY, never ship. The admin's buttons on made-up data inside this browser tab: nothing reaches a server.
import { useEffect, useSyncExternalStore } from "react";
import packs from "@/lib/pro-demo-data.json";
import { emptyEarlyPack, EMPTY_CATALOG, findItem, weekNumber, weeklyItem, type ProCatalog, type ProItem } from "@/lib/pro/catalog";
import { inOwnWords, readNames, toShow, typed, withNames, withOwnWords } from "@/lib/pro/naming";
import type { ProAdmin } from "@/lib/server/pro";

export type { ProAdmin } from "@/lib/server/pro";

const art = packs.flatMap((pack) => pack.items) as ProItem[];
const made = art.slice(0, 5).map(({ marked: _marked, ...item }, index) => ({ ...item, title: String(index + 1) }));
const early: ProItem = { ...art[6]!, opensAt: Date.now() + 2 * 86_400_000, from: { wallpaperId: "made-up", path: "/x", files: [], moved: false } };

let catalog: ProCatalog = {
  ...EMPTY_CATALOG,
  joinUrl: "https://www.patreon.com/example/membership",
  campaignId: "1",
  tiers: [{ id: "10", title: "MrWallpaper Pro", amountCents: 300 }],
  proTierIds: ["10"],
  packs: [
    { id: "testpack0001", title: "MOTIVATIONAL", about: "MOTIVATIONAL PACK", published: false, createdAt: 1, items: made },
    { ...emptyEarlyPack(), items: [early] },
  ],
};
const pictures: Record<string, string> = Object.fromEntries(art.map((item) => [item.id, `/pro-samples/${item.id}-card.jpg`]));
const listeners = new Set<() => void>();
let shown = view();

function view(): ProAdmin {
  return {
    catalog,
    pictures,
    freeId: weeklyItem(catalog, Date.now())?.id ?? null,
    keysSet: true,
    connected: true,
    messages: true,
    lastCheck: Date.now(),
    members: 3,
  };
}
// Kept in this browser the way the real one is kept in storage, so a reload can be tried.
const KEPT = "pro-sample-catalog";
let read = false;
export function useSample() {
  useEffect(() => {
    if (read) return;
    read = true;
    const kept = localStorage.getItem(KEPT);
    if (!kept) return;
    catalog = JSON.parse(kept) as ProCatalog;
    shown = view();
    listeners.forEach((tell) => tell());
  }, []);
  return useStore();
}
const useStore = () => useSyncExternalStore((tell) => (listeners.add(tell), () => void listeners.delete(tell)), () => shown, () => shown);

async function change(edit: (now: ProCatalog) => ProCatalog) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  catalog = edit(catalog);
  localStorage.setItem(KEPT, JSON.stringify(catalog));
  shown = view();
  listeners.forEach((tell) => tell());
  return { ok: true as const };
}
const eachItem = (edit: (item: ProItem) => ProItem | null) => (now: ProCatalog) => ({
  ...now,
  packs: now.packs.map((pack) => ({ ...pack, items: pack.items.flatMap((item) => edit(item) ?? []) })),
});

export const saveProSettings = ({ data }: { data: Partial<ProCatalog> }): Promise<{ ok: boolean; message?: string }> => change((now) => ({ ...now, ...data }));
export const saveProPack = ({ data: { id, ...sent } }: { data: { id: string; title?: string; about?: string; published?: boolean } }) =>
  change((now) => {
    const existing = now.packs.find((pack) => pack.id === id);
    const pack = { id, title: "New pack", about: "", published: false, createdAt: Date.now(), items: [], ...existing, ...sent };
    return { ...now, packs: [...now.packs.filter((entry) => entry.id !== id), typed(pack, sent)] };
  });
export const renameProItem = ({ data }: { data: { id: string; title: string } }) =>
  change((now) => ({ ...now, packs: eachItem((item) => (item.id === data.id ? { ...item, title: data.title, named: true } : item))(now).packs.map((pack) => (pack.items.some((item) => item.id === data.id) ? typed(pack, { item: data.id }) : pack)) }));
export const removeProItem = ({ data }: { data: { id: string } }) => change(eachItem((item) => (item.id === data.id ? null : item)));
export const setWeeklyFree = ({ data }: { data: { id: string | null } }) =>
  change((now) => ({ ...now, weekly: data.id ? { week: weekNumber(Date.now()), itemId: data.id } : null }));
export const putBackProNames = ({ data }: { data: { id: string } }) => change((now) => withOwnWords(now, data.id));
export const markProItem = ({ data }: { data: FormData }) => {
  const marked = URL.createObjectURL(data.get("marked") as Blob);
  return change(eachItem((item) => (item.id === data.get("id") ? { ...item, marked } : item)));
};

const NAMES = ["Violet Dunes at Dusk", "Night Silk Folds", "Sunset Rings", "Moon Orbs", "Aurora Line", "Peach Silk", "Desert Noon"];
let round = 0;
/** This copy has no OpenAI key, so the words are made up. */
export async function writeProNames({ data }: { data: { id: string; pictures: Record<string, string>; not: string[] } }) {
  await new Promise((resolve) => setTimeout(resolve, 4_000));
  const items = toShow(inOwnWords(catalog.packs.find((pack) => pack.id === data.id)!).items);
  console.info("pictures sent, in KB", items.map((item) => Math.round(data.pictures[item.id]!.length / 1365)));
  round += 1;
  const names = readNames(
    {
      title: round % 2 ? "Soft Light" : "Quiet Shapes",
      about: round % 2 ? "Smooth dunes, silk folds and glowing rings in calm evening colors." : "Rounded forms and gentle gradients that keep your screen calm.",
      designs: items.map((_, index) => ({ number: index + 1, name: NAMES[(index + round - 1) % NAMES.length] })),
    },
    items,
  );
  if (names) await change((now) => withNames(now, data.id, names));
  return names ? { ok: true as const, names } : { ok: false as const, message: "No names" };
}

export async function addDesign(packId: string, design: { title: string; width: number; height: number; blur: string; card: Blob; marked: Blob }) {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  pictures[id] = URL.createObjectURL(design.card);
  const { title, width, height, blur } = design;
  const item: ProItem = { id, title, width, height, blur, bytes: 1, mime: "image/jpeg", addedAt: Date.now(), marked: URL.createObjectURL(design.marked) };
  await change((now) => ({ ...now, packs: now.packs.map((pack) => (pack.id === packId ? { ...pack, items: [...pack.items, item] } : pack)) }));
  return Boolean(findItem(catalog, id));
}
