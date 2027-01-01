// TEST COPY ONLY, never ship. Plays someone with or without Pro inside this browser tab: /app?who=member, free, ended, declined, connected, failed, guest.
import { createServerFn } from "@tanstack/react-start";
import { useSyncExternalStore } from "react";
import { shelfOf } from "@/lib/pro/shelf";
import type { CurrentUserState } from "@/lib/auth/use-current-user";
import type { MyPro, ProDownload } from "@/lib/server/pro";

const IDS = ["violetdunes01", "auroraline02", "nightsilk003", "sunsetrings5", "moonorbs0004", "desertnoon06", "mintmarbles7", "peachsilk008"];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function who(): string {
  if (typeof window === "undefined") return "guest";
  const asked = new URLSearchParams(window.location.search).get("who");
  if (asked) sessionStorage.setItem("who", asked);
  return sessionStorage.getItem("who") ?? "guest";
}

let pending = true;
const tell = new Set<() => void>();
if (typeof window !== "undefined") {
  who();
  setTimeout(() => {
    pending = false;
    tell.forEach((one) => one());
  }, 400);
}
const PENDING: CurrentUserState = { user: null, isPending: true, refetch: async () => undefined };
const GUEST: CurrentUserState = { ...PENDING, isPending: false };
const SIGNED: CurrentUserState = { ...GUEST, user: { id: "made-up", displayName: "Made Up", primaryEmail: "made-up@example.com", profileImageUrl: null, isDevFallback: true } };
export const useCurrentUserState = (): CurrentUserState =>
  useSyncExternalStore(
    (one) => (tell.add(one), () => void tell.delete(one)),
    () => (pending ? PENDING : who() === "guest" ? GUEST : SIGNED),
    () => PENDING,
  );

const sampleShelf = createServerFn({ method: "GET" }).handler(async () => shelfOf(await (await import("@/lib/server/pro.server")).visitorCatalog()));
const art = (id: string) => (IDS.includes(id) ? id : IDS[id.charCodeAt(6) % IDS.length]!);
export async function getMyPro(): Promise<MyPro> {
  Object.assign(window, { asks: ((window as { asks?: number }).asks ?? 0) + 1 });
  await wait(700);
  const now = who();
  document.cookie = `who=${now}; path=/`;
  if (now === "failed") throw new Error("made up");
  const role = now === "admin" || now === "moderator" ? now : null;
  const pro = ["member", "cancelled", "gift"].includes(now) || role !== null;
  return {
    signedIn: now !== "guest",
    connected: ["member", "cancelled", "declined", "ended", "connected"].includes(now),
    pro,
    until: now === "cancelled" ? Date.now() + 9 * 86_400_000 : null,
    status: now === "declined" ? "declined" : now === "ended" || now === "cancelled" ? "cancelled" : now === "member" ? "active" : "none",
    gift: now === "gift",
    role,
    pictures: pro ? new Proxy({}, { get: (_, id) => (typeof id === "string" ? `/pro-samples/${art(id)}-card.jpg` : undefined) }) : {},
    shelf: pro ? await sampleShelf() : [],
  };
}
export async function openProDesign({ data }: { data: { id: string } }): Promise<ProDownload> {
  await wait(1200);
  const flag = (name: string) => sessionStorage.getItem(name) !== null;
  if (flag("gone")) return { ok: false, why: "gone" };
  if (!["member", "cancelled", "gift", "admin", "moderator"].includes(who())) return { ok: false, why: "locked" };
  if (flag("noopen")) throw new Error("made up");
  const url = `/pro-samples/${art(data.id)}-preview.jpg`;
  // A link that ran out, the first time only.
  const old = flag("old");
  sessionStorage.removeItem("old");
  return { ok: true, url: old ? "/pro-samples/ran-out.jpg" : url, preview: url, filename: "made-up.jpg" };
}
