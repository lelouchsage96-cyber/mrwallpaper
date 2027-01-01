import type { ProCatalog } from "./catalog.ts";

/**
 * Who has Pro. Patreon says who pays; these rules turn that into yes or no.
 *
 * Patreon's messages can arrive late, twice or in the wrong order, so nothing
 * here depends on which message came: only on the state the membership is in.
 */

export type ProMember = {
  userId: string;
  patreonId: string | null;
  memberId: string | null;
  /** Patreon gives this person a tier with Pro right now. */
  active: boolean;
  /** Cancelled, but paid up to this moment. */
  paidUntil: number | null;
  status: "active" | "declined" | "cancelled" | "none";
  connectedAt: number;
  /** When Patreon last told us, by message or by the daily check. */
  confirmedAt: number;
  /** Switched on by an admin, with no payment behind it. */
  gift: boolean;
  /** Runs the site with its owner. Pro comes with the role and ends with it. */
  role?: StaffRole | null;
};

export type StaffRole = "admin" | "moderator";

/** The role that gives Pro, from what the site has on someone. */
export const staffRole = (role: string, status: string): StaffRole | null =>
  status === "active" && (role === "admin" || role === "moderator") ? role : null;

const DAY = 24 * 60 * 60_000;
/** A membership nobody could confirm for this long stops counting. */
export const TRUST_FOR = 35 * DAY;
/** How often everyone is checked against Patreon's own list. */
export const CHECK_EVERY = DAY;

export type ProAccess = { pro: boolean; until: number | null };

export function proAccess(member: ProMember | null, now: number): ProAccess {
  if (!member) return { pro: false, until: null };
  if (member.gift || member.role) return { pro: true, until: null };
  return paidAccess(member, now);
}

/** What Patreon alone gives. */
export function paidAccess(member: ProMember, now: number): ProAccess {
  if (member.active) return { pro: now - member.confirmedAt < TRUST_FOR, until: null };
  if (member.paidUntil !== null && member.paidUntil > now) return { pro: true, until: member.paidUntil };
  return { pro: false, until: null };
}

export function newMember(userId: string, now: number): ProMember {
  return {
    userId,
    patreonId: null,
    memberId: null,
    active: false,
    paidUntil: null,
    status: "none",
    connectedAt: now,
    confirmedAt: now,
    gift: false,
  };
}

type Ref = { id?: string } | null | undefined;

/** The part of Patreon's "member" answer that is used here. */
export type PatreonMember = {
  type?: string;
  id: string;
  attributes?: {
    patron_status?: string | null;
    currently_entitled_amount_cents?: number | null;
    last_charge_date?: string | null;
    last_charge_status?: string | null;
    pledge_cadence?: number | null;
  };
  relationships?: {
    user?: { data?: Ref };
    campaign?: { data?: Ref };
    currently_entitled_tiers?: { data?: Ref[] | null };
  };
};

export const patreonUserId = (member: PatreonMember): string | null => member.relationships?.user?.data?.id ?? null;

/** The same day some months later, or that month's last day. */
export function addMonths(from: number, months: number): number {
  const date = new Date(from);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.getTime();
}

function givesPro(member: PatreonMember, catalog: Pick<ProCatalog, "proTierIds" | "tiers">): boolean {
  const tiers = (member.relationships?.currently_entitled_tiers?.data ?? []).flatMap((tier) => tier?.id ?? []);
  if (catalog.proTierIds.length > 0) return tiers.some((id) => catalog.proTierIds.includes(id));
  return tiers.length > 0 && (member.attributes?.currently_entitled_amount_cents ?? 0) > 0;
}

/**
 * The saved record after Patreon described a membership. `answer` is null when
 * Patreon has no membership for this person.
 */
export function readMembership(
  before: ProMember,
  answer: PatreonMember | null,
  catalog: Pick<ProCatalog, "proTierIds" | "tiers">,
  now: number,
): ProMember {
  const after: ProMember = { ...before, active: false, paidUntil: null, confirmedAt: now };
  if (!answer) return { ...after, status: "none" };
  after.memberId = answer.id;
  const { patron_status: status, last_charge_date: charged, last_charge_status, pledge_cadence } = answer.attributes ?? {};
  const entitled = givesPro(answer, catalog);
  if (status !== "former_patron") {
    return { ...after, active: entitled, status: status === "declined_patron" ? "declined" : entitled ? "active" : "none" };
  }
  // Cancelled. What was paid for is kept to its end; a refund ends it at once.
  // Patreon no longer says which tier it was. Someone who joined, cancelled and only then connected
  // has paid for Pro all the same when the page sells nothing else.
  const onlyPro = catalog.tiers.length > 0 && catalog.tiers.every((tier) => catalog.proTierIds.includes(tier.id));
  const hadPro = entitled || onlyPro || paidAccess(before, now).pro;
  const paidOn = charged ? Date.parse(charged) : Number.NaN;
  if (hadPro && last_charge_status === "Paid" && Number.isFinite(paidOn)) {
    const months = pledge_cadence && pledge_cadence > 0 ? pledge_cadence : 1;
    after.paidUntil = addMonths(paidOn, months);
  }
  return { ...after, status: "cancelled" };
}
