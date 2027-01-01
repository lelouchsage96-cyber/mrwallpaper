import { createHmac } from "node:crypto";
import type { PatreonMember } from "./member.ts";
import type { ProBucket, PutOptions } from "./store.ts";

/** Stand-ins for the private bucket and for Patreon, used only by the tests. */

export class MemoryBucket implements ProBucket {
  readonly files = new Map<string, { bytes: Uint8Array<ArrayBuffer>; etag: string; meta?: Record<string, string>; http?: PutOptions["httpMetadata"] }>();
  private count = 0;

  async get(key: string) {
    const file = this.files.get(key);
    if (!file) return null;
    return {
      etag: file.etag,
      size: file.bytes.length,
      httpMetadata: file.http,
      body: new Response(file.bytes).body!,
      text: async () => new TextDecoder().decode(file.bytes),
    };
  }
  async put(key: string, value: string | ArrayBuffer | Uint8Array, options?: PutOptions) {
    const now = this.files.get(key);
    const match = options?.onlyIf?.etagMatches;
    if (match !== undefined && now?.etag !== match) return null;
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
    const etag = String((this.count += 1));
    this.files.set(key, { bytes, etag, meta: options?.customMetadata, http: options?.httpMetadata });
    return { etag };
  }
  async delete(key: string | string[]) {
    for (const one of [key].flat()) this.files.delete(one);
  }
  async list({ prefix, cursor }: { prefix: string; cursor?: string }) {
    // Two at a time, so the paging is used too.
    const keys = [...this.files.keys()].filter((key) => key.startsWith(prefix)).sort();
    const from = Number(cursor ?? 0);
    const objects = keys.slice(from, from + 2).map((key) => ({ key, customMetadata: this.files.get(key)!.meta }));
    return { objects, truncated: from + 2 < keys.length, cursor: String(from + 2) };
  }
}

export const CAMPAIGN = "9001";
export const PRO_TIER = "501";
const OTHER_TIER = "502";
const HOOK_SECRET = "made-up-hook-secret";

/** A made-up Patreon page whose members can join, cancel and be refunded. */
export class FakePatreon {
  readonly members = new Map<string, PatreonMember>();
  readonly calls: string[] = [];
  hooks: Array<{ uri: string; secret: string }> = [];
  down = false;
  /** Leaves the membership out of a visitor's own answer. */
  shy = false;
  renewals = 0;

  join(person: string, at: number, extra: Partial<PatreonMember["attributes"]> & { tier?: string } = {}): void {
    const { tier = PRO_TIER, ...attributes } = extra;
    this.members.set(person, {
      type: "member",
      id: `m-${person}`,
      attributes: {
        patron_status: "active_patron",
        currently_entitled_amount_cents: 300,
        last_charge_date: new Date(at).toISOString(),
        last_charge_status: "Paid",
        pledge_cadence: 1,
        ...attributes,
      },
      relationships: {
        user: { data: { id: person } },
        campaign: { data: { id: CAMPAIGN } },
        currently_entitled_tiers: { data: [{ id: tier }] },
      },
    });
  }
  joinOtherTier(person: string, at: number): void {
    this.join(person, at, { tier: OTHER_TIER, currently_entitled_amount_cents: 100 });
  }
  change(person: string, attributes: PatreonMember["attributes"], keepTier = false): void {
    const member = structuredClone(this.members.get(person)!);
    member.attributes = { ...member.attributes, ...attributes };
    if (!keepTier) member.relationships!.currently_entitled_tiers = { data: [] };
    this.members.set(person, member);
  }
  cancel(person: string): void {
    this.change(person, { patron_status: "former_patron", currently_entitled_amount_cents: 0 });
  }

  /** The message Patreon would send now, with its signature. */
  message(person: string, member = this.members.get(person)!): { body: Uint8Array; signature: string } {
    const body = new TextEncoder().encode(JSON.stringify({ data: member }));
    return { body, signature: createHmac("md5", HOOK_SECRET).update(body).digest("hex") };
  }

  fetch = async (address: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(address);
    this.calls.push(`${init.method ?? "GET"} ${url.pathname}`);
    if (this.down) return new Response("busy", { status: 503 });
    if (url.pathname === "/api/oauth2/token") {
      const form = new URLSearchParams(String(init.body));
      if (form.get("client_secret") !== "made-up-client-secret") return new Response("no", { status: 401 });
      if (form.get("grant_type") === "refresh_token") this.renewals += 1;
      const who = form.get("grant_type") === "refresh_token" ? `owner-${this.renewals}` : (form.get("code") ?? "").replace("code-", "");
      if (!who) return new Response("no", { status: 400 });
      return Response.json({ access_token: `token-${who}`, refresh_token: `renew-${who}`, expires_in: 31 * 24 * 3600 });
    }
    const token = new Headers(init.headers).get("Authorization")?.replace("Bearer token-", "") ?? "";
    const owner = token.startsWith("owner");
    const path = url.pathname.replace("/api/oauth2/v2", "");
    if (path === "/identity") {
      const own = this.members.get(token);
      const elsewhere = { type: "member", id: "x", attributes: { patron_status: "active_patron" }, relationships: { campaign: { data: { id: "777" } } } };
      return Response.json({
        data: { type: "user", id: token },
        included: [elsewhere, ...(own && !this.shy ? [own] : [])],
      });
    }
    if (!owner) return new Response("no", { status: 403 });
    if (path === "/campaigns") {
      return Response.json({
        data: [{ type: "campaign", id: CAMPAIGN, attributes: { url: "https://www.patreon.com/made_up_page" } }],
        included: [
          { type: "tier", id: PRO_TIER, attributes: { title: "Pro", amount_cents: 300, published: true } },
          { type: "tier", id: OTHER_TIER, attributes: { title: "Tip jar", amount_cents: 100, published: true } },
          { type: "tier", id: "500", attributes: { title: "Free", amount_cents: 0, published: true } },
        ],
      });
    }
    if (path === "/webhooks") {
      if (init.method === "POST") {
        const asked = JSON.parse(String(init.body)) as { data: { attributes: { uri: string } } };
        this.hooks.push({ uri: asked.data.attributes.uri, secret: HOOK_SECRET });
      }
      const hooks = this.hooks.map((attributes, id) => ({ type: "webhook", id: String(id), attributes }));
      return Response.json({ data: init.method === "POST" ? hooks.at(-1) : hooks });
    }
    if (path === `/campaigns/${CAMPAIGN}/members`) {
      // One a page, so the paging is used too.
      const people = [...this.members.values()];
      const at = Number(url.searchParams.get("page[cursor]") ?? 0);
      const next = at + 1 < people.length ? String(at + 1) : null;
      return Response.json({ data: people.slice(at, at + 1), meta: { pagination: { cursors: { next } } } });
    }
    const one = /^\/members\/m-(.+)$/.exec(path)?.[1];
    const member = one ? this.members.get(one) : undefined;
    return member ? Response.json({ data: member }) : new Response("gone", { status: 404 });
  };
}
