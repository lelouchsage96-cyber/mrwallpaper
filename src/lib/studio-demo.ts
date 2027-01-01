// TEST COPY ONLY, never ship: made-up people, kept in this browser tab only.
import type { OpsSession, OpsUserRow } from "./types";

const people = [
  ["new", "New Friend", "user", "active"],
  ["asha", "Asha Sample", "user", "active"],
  ["bikash", "Bikash Sample", "user", "active"],
  ["mod", "Sample Moderator", "moderator", "active"],
  ["long", "A Member With Quite A Long Name", "user", "suspended"],
  ["admin", "Sample Admin", "admin", "active"],
].map(([userId, name, role, status]) => ({ userId, name, email: `${userId}@example.com`, role, status, isPremium: false })) as OpsUserRow[];
const on = new Set(["mod", "asha"]);

export const getOpsSession = async (): Promise<OpsSession> => ({ role: "admin", canClaim: false, canModerate: true, canAdmin: true });
export const listOpsUsers = async () => ({ items: people });
export const listMockupAccess = async () => ({ userIds: [...on] });
export const setMockupAccess = async ({ data }: { data: { userId: string; allowed: boolean } }) => {
  await new Promise((done) => setTimeout(done, 250));
  if (data.allowed) on.add(data.userId);
  else on.delete(data.userId);
  return { ok: true };
};
export const updateOpsUser = async ({ data }: { data: { userId: string; role?: string; status?: string } }): Promise<{ ok: boolean; message?: string }> => {
  if (data.role && data.role !== "moderator") on.delete(data.userId);
  return { ok: true };
};
const pro = new Map<string, { userId: string; until: number | null; gift: boolean }>([["bikash", { userId: "bikash", until: null, gift: true }]]);
export const listProMembers = async () => ({ people: [...pro.values()] });
export const giftPro = async ({ data }: { data: { userId: string; on: boolean } }) => {
  if (data.on) pro.set(data.userId, { userId: data.userId, until: null, gift: true });
  else pro.delete(data.userId);
  return { person: pro.get(data.userId) ?? null };
};
