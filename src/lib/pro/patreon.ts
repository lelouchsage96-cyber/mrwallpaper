import { priceLabel, safeJoinUrl, type ProTier } from "./catalog.ts";
import {
  CHECK_EVERY,
  newMember,
  patreonUserId,
  readMembership,
  type PatreonMember,
  type ProMember,
} from "./member.ts";
import { webhookSignatureOk } from "./secrets.ts";
import type { OwnerKeys, ProStore } from "./store.ts";

/**
 * Everything the site says to Patreon and hears from it (their API, version 2).
 *
 * - A visitor connects once. We ask Patreon who they are and whether they are a
 *   member of this site's page, and keep only that: no email, no other pages.
 * - Patreon sends a message when someone joins, changes or cancels. The message
 *   is only a nudge: the current state is read back from Patreon, so late,
 *   repeated or out-of-order messages can't switch anyone the wrong way.
 * - Once a day the whole member list is compared, in case a message got lost.
 */

const SITE = "https://www.patreon.com";
const API = `${SITE}/api/oauth2/v2`;
/** Patreon asks every program to say what it is. */
const AGENT = "MrWallpaper Pro (https://mrwallpaper.org)";
export const CALLBACK_PATH = "/auth/patreon/callback";
export const WEBHOOK_PATH = "/api/patreon/webhook";
const MEMBER_FIELDS = "patron_status,currently_entitled_amount_cents,last_charge_date,last_charge_status,pledge_cadence";
const TRIGGERS = [
  "members:create",
  "members:update",
  "members:delete",
  "members:pledge:create",
  "members:pledge:update",
  "members:pledge:delete",
];
const DAY = 24 * 60 * 60_000;

export type PatreonApp = {
  clientId: string;
  clientSecret: string;
  /** This site's address, without a slash at the end. */
  site: string;
  store: ProStore;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  now: () => number;
};

export class PatreonError extends Error {
  readonly status: number;
  constructor(step: string, status: number) {
    super(`patreon: ${step} answered ${status}`);
    this.name = "PatreonError";
    this.status = status;
  }
}

type Resource = {
  type: string;
  id: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: unknown } | undefined>;
};
type Answer = {
  data?: Resource | Resource[];
  included?: Resource[];
  meta?: { pagination?: { cursors?: { next?: string | null } } };
};

/** The page a browser is sent to, to say yes. */
export function authorizeUrl(app: Pick<PatreonApp, "clientId" | "site">, as: "member" | "owner", state: string): string {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: app.site + CALLBACK_PATH,
    // For a visitor, "identity" alone: who they are, and their membership of this page only.
    scope: as === "owner" ? "identity campaigns campaigns.members w:campaigns.webhook" : "identity",
    state,
  });
  return `${SITE}/oauth2/authorize?${query}`;
}

/** What looks wrong with the two keys, told apart without ever showing them. */
export function keyFault({ clientId, clientSecret }: Pick<PatreonApp, "clientId" | "clientSecret">): "same" | "chars" | "short" | null {
  if (clientId === clientSecret) return "same";
  if (/[^\w-]/.test(clientId + clientSecret)) return "chars";
  return Math.min(clientId.length, clientSecret.length) < 30 ? "short" : null;
}

/**
 * Asks Patreon whether it knows the two keys, with a made-up code. It answers
 * "invalid_client" when it doesn't, and complains about the code when it does.
 * No clear answer counts as fine, so this never stands in the way.
 */
export async function keysRefused(app: PatreonApp): Promise<boolean> {
  try {
    const response = await app.fetch(`${SITE}/api/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": AGENT },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: "key-check",
        redirect_uri: app.site + CALLBACK_PATH,
        client_id: app.clientId,
        client_secret: app.clientSecret,
      }).toString(),
      signal: AbortSignal.timeout(4_000),
    });
    if (response.ok) return false;
    return ((await response.json()) as { error?: unknown }).error === "invalid_client";
  } catch {
    return false;
  }
}

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };

async function tokens(app: PatreonApp, grant: Record<string, string>): Promise<Tokens> {
  const response = await app.fetch(`${SITE}/api/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": AGENT },
    body: new URLSearchParams({ ...grant, client_id: app.clientId, client_secret: app.clientSecret }).toString(),
  });
  if (!response.ok) throw new PatreonError("sign-in", response.status);
  const answer = (await response.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!answer.access_token) throw new PatreonError("sign-in", 0);
  return {
    accessToken: answer.access_token,
    refreshToken: answer.refresh_token ?? "",
    expiresAt: app.now() + (answer.expires_in ?? 0) * 1_000,
  };
}

const withCode = (app: PatreonApp, code: string) =>
  tokens(app, { grant_type: "authorization_code", code, redirect_uri: app.site + CALLBACK_PATH });

async function ask(app: PatreonApp, token: string, path: string, query: Record<string, string> = {}, body?: unknown): Promise<Answer> {
  const search = new URLSearchParams(query).toString();
  const response = await app.fetch(`${API}${path}${search ? `?${search}` : ""}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": AGENT,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new PatreonError(path.split("/")[1] ?? "", response.status);
  return (await response.json()) as Answer;
}

const list = (answer: Answer): Resource[] => (Array.isArray(answer.data) ? answer.data : answer.data ? [answer.data] : []);

/** The site's own keys, renewed a few days before they run out. */
async function ownerKeys(app: PatreonApp): Promise<OwnerKeys | null> {
  const keys = await app.store.owner();
  if (!keys || keys.expiresAt - app.now() > 5 * DAY) return keys;
  try {
    const fresh = await tokens(app, { grant_type: "refresh_token", refresh_token: keys.refreshToken });
    const next = { ...keys, ...fresh, refreshToken: fresh.refreshToken || keys.refreshToken };
    await app.store.saveOwner(next);
    return next;
  } catch (error) {
    // Someone else may have renewed them at the same moment. Otherwise the old ones may still have a few days.
    const again = await app.store.owner();
    if (again && again.accessToken !== keys.accessToken) return again;
    if (keys.expiresAt > app.now()) return keys;
    throw error;
  }
}

/** Every member of this site's page, from Patreon's own list. */
async function* allMembers(app: PatreonApp, keys: OwnerKeys): AsyncGenerator<PatreonMember> {
  let cursor: string | null = null;
  for (let page = 0; page < 200; page += 1) {
    const answer: Answer = await ask(app, keys.accessToken, `/campaigns/${keys.campaignId}/members`, {
      include: "user,currently_entitled_tiers",
      "fields[member]": MEMBER_FIELDS,
      "page[count]": "500",
      ...(cursor ? { "page[cursor]": cursor } : {}),
    });
    yield* list(answer) as unknown as PatreonMember[];
    cursor = answer.meta?.pagination?.cursors?.next ?? null;
    if (!cursor) return;
  }
  // Stopping early would look like people had left.
  throw new Error("patreon: the member list never ended");
}

/** The visitor said yes on Patreon: remember who they are and whether they pay. `moved`: another account here had it until now. */
export async function connectMember(app: PatreonApp, userId: string, code: string): Promise<{ member: ProMember; moved: boolean }> {
  const keys = await ownerKeys(app);
  if (!keys) throw new Error("patreon: the site's own page is not connected yet");
  const { accessToken } = await withCode(app, code);
  const answer = await ask(app, accessToken, "/identity", {
    include: "memberships,memberships.currently_entitled_tiers,memberships.campaign",
    "fields[member]": MEMBER_FIELDS,
  });
  const person = list(answer)[0];
  if (!person?.id) throw new PatreonError("identity", 0);
  // The visitor's key is dropped here: from now on the site's own keys answer.

  let membership =
    ((answer.included ?? []).filter((entry) => entry.type === "member") as unknown as PatreonMember[]).find(
      (entry) => entry.relationships?.campaign?.data?.id === keys.campaignId,
    ) ?? null;
  if (!membership) {
    // Patreon may leave the membership out of a visitor's own answer.
    for await (const entry of allMembers(app, keys)) {
      if (patreonUserId(entry) === person.id) {
        membership = entry;
        break;
      }
    }
  }

  const now = app.now();
  const before = (await app.store.member(userId)) ?? newMember(userId, now);
  // One Patreon account, one site account: connecting it here ends it elsewhere.
  const elsewhere = await app.store.accountFor(person.id);
  let moved = false;
  if (elsewhere && elsewhere !== userId) {
    const other = await app.store.member(elsewhere);
    if (other) {
      moved = true;
      await app.store.saveMember({ ...other, patreonId: null, memberId: null, active: false, paidUntil: null, status: "none" });
      // Paid time follows the person to their new account.
      if (!before.active && before.patreonId !== person.id) Object.assign(before, { active: other.active, paidUntil: other.paidUntil });
    }
  }
  const member: ProMember = {
    ...readMembership(before, membership, await app.store.catalog(), now),
    patreonId: person.id,
    connectedAt: now,
  };
  await app.store.saveMember(member);
  await app.store.linkAccount(person.id, userId);
  return { member, moved };
}

/** The owner said yes: find their page and its tiers, and ask Patreon to send messages here. */
export async function connectOwner(app: PatreonApp, code: string): Promise<{ page: string; messages: boolean }> {
  const fresh = await withCode(app, code);
  const answer = await ask(app, fresh.accessToken, "/campaigns", {
    include: "tiers",
    "fields[campaign]": "url,vanity,patron_count",
    "fields[tier]": "title,amount_cents,published",
  });
  const campaign = list(answer)[0];
  if (!campaign) throw new Error("patreon: this account has no creator page");
  const tiers: ProTier[] = (answer.included ?? [])
    .filter((entry) => entry.type === "tier" && Number(entry.attributes?.amount_cents) > 0 && entry.attributes?.published !== false)
    .map((entry) => ({
      id: entry.id,
      title: String(entry.attributes?.title ?? "Membership"),
      amountCents: Number(entry.attributes?.amount_cents),
    }))
    .sort((a, b) => a.amountCents - b.amountCents);

  let webhookSecret: string | null = null;
  try {
    webhookSecret = await askForMessages(app, fresh.accessToken, campaign.id);
  } catch (error) {
    // The daily check still works without them; the admin page says so.
    console.error("[pro] messages from Patreon", error);
  }
  await app.store.saveOwner({ ...fresh, campaignId: campaign.id, webhookSecret, connectedAt: app.now() });

  const page = safeJoinUrl(String(campaign.attributes?.url ?? ""));
  await app.store.changeCatalog((catalog) => {
    const known = catalog.proTierIds.filter((id) => tiers.some((tier) => tier.id === id));
    // First time: the tier called Pro, or else every paid tier.
    const named = tiers.filter((tier) => /\bpro\b/i.test(tier.title)).map((tier) => tier.id);
    const proTierIds = known.length > 0 ? known : named;
    const cheapest = tiers.find((tier) => proTierIds.includes(tier.id)) ?? tiers[0];
    return {
      ...catalog,
      campaignId: campaign.id,
      tiers,
      proTierIds,
      joinUrl: page || catalog.joinUrl,
      price: cheapest ? priceLabel(cheapest.amountCents) : catalog.price,
    };
  });
  return { page, messages: webhookSecret !== null };
}

async function askForMessages(app: PatreonApp, token: string, campaignId: string): Promise<string | null> {
  const uri = app.site + WEBHOOK_PATH;
  const existing = list(await ask(app, token, "/webhooks", { "fields[webhook]": "uri,secret,paused" })).find(
    (entry) => entry.attributes?.uri === uri && entry.attributes?.paused !== true,
  );
  if (typeof existing?.attributes?.secret === "string") return existing.attributes.secret;
  const made = await ask(app, token, "/webhooks", {}, {
    data: {
      type: "webhook",
      attributes: { triggers: TRIGGERS, uri },
      relationships: { campaign: { data: { type: "campaign", id: campaignId } } },
    },
  });
  const secret = list(made)[0]?.attributes?.secret;
  return typeof secret === "string" ? secret : null;
}

/** A message from Patreon. Answers with the status to send back. */
export async function hearFromPatreon(app: PatreonApp, body: Uint8Array, signature: string): Promise<number> {
  const keys = await ownerKeys(app).catch(() => app.store.owner());
  if (!keys?.webhookSecret || !webhookSignatureOk(keys.webhookSecret, body, signature)) return 401;

  const answer = JSON.parse(new TextDecoder().decode(body)) as Answer;
  const told = list(answer)[0] as unknown as PatreonMember | undefined;
  if (told?.type !== "member") return 200;
  if ((told.relationships?.campaign?.data?.id ?? keys.campaignId) !== keys.campaignId) return 200;
  const patreonId = patreonUserId(told);
  const userId = patreonId ? await app.store.accountFor(patreonId) : null;
  // Someone who joined but hasn't connected yet. Nothing is kept about them.
  if (!userId) return 200;
  const before = await app.store.member(userId);
  if (!before || before.patreonId !== patreonId) return 200;

  let current: PatreonMember | null = told;
  try {
    const latest = await ask(app, keys.accessToken, `/members/${encodeURIComponent(told.id)}`, {
      include: "user,currently_entitled_tiers",
      "fields[member]": MEMBER_FIELDS,
    });
    current = (list(latest)[0] as unknown as PatreonMember | undefined) ?? told;
  } catch (error) {
    if (error instanceof PatreonError && error.status === 404) current = null;
    // Patreon is busy: go by the message, and the daily check puts it right if needed.
    else console.error("[pro] reading a membership back", error);
  }
  await app.store.saveMember(readMembership(before, current, await app.store.catalog(), app.now()));
  return 200;
}

/** Compares everyone who connected with Patreon's list. At most once a day, unless forced. */
export async function checkEveryone(app: PatreonApp, force = false): Promise<{ checked: number; changed: number } | null> {
  const now = app.now();
  if (!(await app.store.claimCheck(now, force ? 0 : CHECK_EVERY))) return null;
  const keys = await ownerKeys(app);
  if (!keys) return null;
  const connected = (await app.store.members()).filter((member) => member.patreonId !== null);
  if (connected.length === 0) return { checked: 0, changed: 0 };

  const found = new Map<string, PatreonMember>();
  for await (const entry of allMembers(app, keys)) {
    const id = patreonUserId(entry);
    if (id) found.set(id, entry);
  }
  const catalog = await app.store.catalog();
  let changed = 0;
  for (const listed of connected) {
    // Read again: a message may have changed it while the list was loading.
    const before = await app.store.member(listed.userId);
    if (!before?.patreonId || before.confirmedAt > now) continue;
    const after = readMembership(before, found.get(before.patreonId) ?? null, catalog, now);
    if (after.active !== before.active || after.paidUntil !== before.paidUntil) changed += 1;
    await app.store.saveMember(after);
  }
  return { checked: connected.length, changed };
}
