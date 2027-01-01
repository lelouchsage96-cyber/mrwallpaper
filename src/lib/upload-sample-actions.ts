// TEST COPY ONLY, never ship. The bulk upload page's calls, answered inside this browser tab: nothing reaches a server.
import { useSyncExternalStore } from "react";
import type { ProPicks } from "@/lib/server/pro";
import type { Category } from "@/lib/types";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const closed = () => new URLSearchParams(location.search).get("closed") === "1";
let log: string[] = [];
const listeners = new Set<() => void>();
export const useLog = () => useSyncExternalStore((tell) => (listeners.add(tell), () => void listeners.delete(tell)), () => log, () => log);

export const getProPicks = async (): Promise<ProPicks> => ({ open: !closed(), earlyDays: 3, earlyAll: true, packs: [], picked: {} });
export const getOpsUploadMeta = async () => ({ categories: [{ id: "abstract", name: "Abstract", slug: "abstract" }, { id: "dark", name: "Dark", slug: "dark" }] as Category[] });
export const checkBatchSeoConflicts = async (_: unknown) => ({ conflicts: {} as Record<string, string> });
const WORDS = ["Chrome Spider-Man in the Rain", "Violet Dunes at Dusk", "Black Porsche at Night", "Soft Silk Folds", "Aurora Over Dark Hills"];
let round = 0;
export async function generateWallpaperSeo(_: unknown) {
  await wait(300);
  const title = WORDS[round++ % WORDS.length]!;
  return { ok: true as const, code: undefined as string | undefined, error: "", seo: { title, description: `${title}, for your phone.`, tags: ["calm", "dark", "phone"], altText: title, primaryKeyword: title.toLowerCase(), categoryId: "abstract" } };
}
export async function uploadOpsWallpaper({ data }: { data: FormData }) {
  await wait(700);
  const marked = data.get("marked") as Blob | null;
  const asked = data.get("early") === "1";
  log = [...log, `${data.get("title")}: ${asked ? `early asked, marked picture ${Math.round((marked?.size ?? 0) / 1024)} KB, blur ${String(data.get("blur")).length} characters` : "for everyone"}`];
  listeners.forEach((tell) => tell());
  return { ok: true as const, error: "" as string, id: "x", slug: "sample", contentType: "wallpaper" as const, early: asked && !closed() };
}
