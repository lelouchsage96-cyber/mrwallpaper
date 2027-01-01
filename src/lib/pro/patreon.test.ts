import assert from "node:assert/strict";
import { test } from "node:test";
import { CAMPAIGN, FakePatreon, MemoryBucket, PRO_TIER } from "./fake-patreon.testkit.ts";
import { addMonths, newMember, proAccess, staffRole, TRUST_FOR } from "./member.ts";
import { authorizeUrl, checkEveryone, connectMember, connectOwner, hearFromPatreon, keyFault, keysRefused, type PatreonApp } from "./patreon.ts";
import { fileSignatureOk, openStep, packStep, seal, signFile, unseal } from "./secrets.ts";
import { ProStore } from "./store.ts";

const DAY = 24 * 60 * 60_000;
const START = Date.parse("2027-01-10T08:00:00Z");
const SECRET = "made-up-site-secret-0123456789";

async function setUp() {
  const patreon = new FakePatreon();
  const bucket = new MemoryBucket();
  const clock = { now: START };
  const app: PatreonApp = {
    clientId: "made-up-client",
    clientSecret: "made-up-client-secret",
    site: "https://mrwallpaper.org",
    store: new ProStore(bucket, SECRET),
    fetch: patreon.fetch,
    now: () => clock.now,
  };
  await connectOwner(app, "code-owner");
  const pro = async (user: string) => proAccess(await app.store.member(user), clock.now);
  const tell = async (person: string) => {
    const { body, signature } = patreon.message(person);
    return hearFromPatreon(app, body, signature);
  };
  return { patreon, bucket, clock, app, pro, tell };
}

test("connecting the owner's page finds its tiers, its address and the price", async () => {
  const { app, patreon } = await setUp();
  const catalog = await app.store.catalog();
  assert.equal(catalog.campaignId, CAMPAIGN);
  assert.deepEqual(catalog.proTierIds, [PRO_TIER]);
  assert.equal(catalog.price, "$3 a month");
  assert.equal(catalog.joinUrl, "https://www.patreon.com/made_up_page");
  assert.equal(catalog.open, false, "connecting must not open Pro by itself");
  assert.deepEqual(patreon.hooks.map((hook) => hook.uri), ["https://mrwallpaper.org/api/patreon/webhook"]);
  await connectOwner(app, "code-owner");
  assert.equal(patreon.hooks.length, 1, "connecting again reuses the same messages");
});

test("the address people come back to is exactly the one registered at Patreon", () => {
  const url = new URL(authorizeUrl({ clientId: "c", site: "https://mrwallpaper.org" }, "member", "state"));
  assert.equal(url.searchParams.get("redirect_uri"), "https://mrwallpaper.org/auth/patreon/callback");
  assert.equal(url.searchParams.get("scope"), "identity");
});

test("someone who pays gets Pro, someone who doesn't doesn't", async () => {
  const { app, patreon, pro } = await setUp();
  patreon.join("ana", START);
  patreon.joinOtherTier("ben", START);
  for (const person of ["ana", "ben", "cy"]) await connectMember(app, `user-${person}`, `code-${person}`);
  assert.equal((await pro("user-ana")).pro, true);
  assert.equal((await pro("user-ben")).pro, false, "a tier without Pro");
  assert.equal((await pro("user-cy")).pro, false, "not a member of this page");
  assert.equal((await pro("nobody")).pro, false);
});

test("a membership Patreon leaves out of the visitor's answer is still found", async () => {
  const { app, patreon, pro } = await setUp();
  patreon.shy = true;
  patreon.join("zed", START);
  patreon.join("ana", START);
  await connectMember(app, "user-ana", "code-ana");
  assert.equal((await pro("user-ana")).pro, true);
});

test("joining after connecting switches Pro on by message", async () => {
  const { app, patreon, pro, tell } = await setUp();
  await connectMember(app, "user-ana", "code-ana");
  assert.equal((await pro("user-ana")).pro, false);
  patreon.join("ana", START);
  assert.equal(await tell("ana"), 200);
  assert.equal((await pro("user-ana")).pro, true);
});

test("cancelling keeps Pro until the paid month ends, then it locks by itself", async () => {
  const { app, patreon, pro, tell, clock } = await setUp();
  patreon.join("ana", START);
  await connectMember(app, "user-ana", "code-ana");
  clock.now += 10 * DAY;
  patreon.cancel("ana");
  await tell("ana");
  assert.deepEqual(await pro("user-ana"), { pro: true, until: Date.parse("2027-02-10T08:00:00Z") });
  // The same message again, and the daily check, change nothing.
  await tell("ana");
  await checkEveryone(app, true);
  assert.equal((await pro("user-ana")).until, Date.parse("2027-02-10T08:00:00Z"));
  clock.now = Date.parse("2027-02-10T08:00:01Z");
  assert.equal((await pro("user-ana")).pro, false);
  patreon.join("ana", clock.now);
  await tell("ana");
  assert.deepEqual(await pro("user-ana"), { pro: true, until: null });
});

test("a refund or a declined card ends Pro at once", async () => {
  const { app, patreon, pro, tell } = await setUp();
  for (const person of ["ana", "ben"]) {
    patreon.join(person, START);
    await connectMember(app, `user-${person}`, `code-${person}`);
  }
  patreon.change("ana", { patron_status: "former_patron", last_charge_status: "Refunded" });
  patreon.change("ben", { patron_status: "declined_patron", last_charge_status: "Declined", currently_entitled_amount_cents: 0 });
  await tell("ana");
  await tell("ben");
  assert.equal((await pro("user-ana")).pro, false);
  assert.equal((await pro("user-ben")).pro, false);
});

test("an old message that arrives late can't undo a newer state", async () => {
  const { app, patreon, pro } = await setUp();
  patreon.join("ana", START);
  await connectMember(app, "user-ana", "code-ana");
  const joined = patreon.message("ana");
  patreon.change("ana", { patron_status: "former_patron", last_charge_status: "Refunded" });
  await hearFromPatreon(app, joined.body, joined.signature);
  assert.equal((await pro("user-ana")).pro, false);
});

test("messages without the right signature are refused and change nothing", async () => {
  const { app, patreon, pro } = await setUp();
  await connectMember(app, "user-ana", "code-ana");
  patreon.join("ana", START);
  const { body, signature } = patreon.message("ana");
  assert.equal(await hearFromPatreon(app, body, ""), 401);
  assert.equal(await hearFromPatreon(app, body, "0".repeat(32)), 401);
  const changed = new TextEncoder().encode(new TextDecoder().decode(body).replace("300", "900"));
  assert.equal(await hearFromPatreon(app, changed, signature), 401);
  assert.equal((await pro("user-ana")).pro, false);
});

test("nothing is kept about people who never connected", async () => {
  const { patreon, bucket, tell } = await setUp();
  patreon.join("stranger", START);
  const before = bucket.files.size;
  assert.equal(await tell("stranger"), 200);
  assert.equal(bucket.files.size, before);
});

test("a lost message is put right by the daily check, once a day", async () => {
  const { app, patreon, pro, clock } = await setUp();
  for (const person of ["ana", "ben", "cy"]) {
    patreon.join(person, START);
    await connectMember(app, `user-${person}`, `code-${person}`);
  }
  await checkEveryone(app);
  patreon.change("ana", { patron_status: "former_patron", last_charge_status: "Refunded" });
  patreon.members.delete("ben");
  clock.now += 60_000;
  assert.equal(await checkEveryone(app), null, "not twice in a day");
  clock.now += DAY;
  assert.deepEqual(await checkEveryone(app), { checked: 3, changed: 2 });
  assert.equal((await pro("user-ana")).pro, false);
  assert.equal((await pro("user-ben")).pro, false);
  assert.equal((await pro("user-cy")).pro, true);
});

test("while Patreon is down, paying members keep Pro and nobody is thrown out", async () => {
  const { app, patreon, pro, clock, tell } = await setUp();
  patreon.join("ana", START);
  await connectMember(app, "user-ana", "code-ana");
  patreon.down = true;
  clock.now += 2 * DAY;
  await assert.rejects(checkEveryone(app));
  assert.equal(await tell("ana"), 200);
  assert.equal((await pro("user-ana")).pro, true);
});

test("a membership nobody can confirm for five weeks stops counting", async () => {
  const { app, patreon, pro, clock } = await setUp();
  patreon.join("ana", START);
  await connectMember(app, "user-ana", "code-ana");
  clock.now += TRUST_FOR - 1;
  assert.equal((await pro("user-ana")).pro, true);
  clock.now += 2;
  assert.equal((await pro("user-ana")).pro, false);
});

test("one Patreon account unlocks one site account", async () => {
  const { app, patreon, pro } = await setUp();
  patreon.join("ana", START);
  assert.equal((await connectMember(app, "user-one", "code-ana")).moved, false);
  assert.equal((await connectMember(app, "user-one", "code-ana")).moved, false, "the same account again");
  assert.equal((await connectMember(app, "user-two", "code-ana")).moved, true);
  assert.equal((await pro("user-one")).pro, false);
  assert.equal((await pro("user-two")).pro, true);
  await app.store.forget("user-one");
  assert.equal(await app.store.accountFor("ana"), "user-two");
  await app.store.forget("user-two");
  assert.equal(await app.store.accountFor("ana"), null);
});

test("a gift stays on whatever Patreon says", async () => {
  const { app, patreon, pro, tell } = await setUp();
  patreon.join("ana", START);
  const { member } = await connectMember(app, "user-ana", "code-ana");
  await app.store.saveMember({ ...member, gift: true });
  patreon.change("ana", { patron_status: "former_patron", last_charge_status: "Refunded" });
  await tell("ana");
  assert.equal((await pro("user-ana")).pro, true);
});

test("admins and moderators have Pro with the role, and only as long as they hold it", async () => {
  const { app, patreon, pro, bucket } = await setUp();
  const key = "pro/members/user-ana.json";
  assert.deepEqual([staffRole("admin", "active"), staffRole("moderator", "active"), staffRole("user", "active"), staffRole("admin", "suspended")], ["admin", "moderator", null, null]);
  await app.store.setRole("user-ana", null, START);
  assert.equal(bucket.files.has(key), false, "nothing is kept about a plain member");
  await app.store.setRole("user-ana", "moderator", START);
  assert.equal((await pro("user-ana")).pro, true);
  await app.store.setRole("user-ana", null, START);
  assert.equal((await pro("user-ana")).pro, false);
  assert.equal(bucket.files.has(key), false);

  // The role goes, what they pay for or were given stays.
  patreon.join("ana", START);
  await connectMember(app, "user-ana", "code-ana");
  await app.store.setRole("user-ana", "admin", START);
  await checkEveryone(app, true);
  assert.equal((await app.store.member("user-ana"))!.role, "admin", "Patreon's daily check leaves the role alone");
  await app.store.setRole("user-ana", null, START);
  assert.equal((await pro("user-ana")).pro, true);
  await app.store.saveMember({ ...newMember("user-ben", START), gift: true });
  await app.store.setRole("user-ben", "moderator", START);
  await app.store.setRole("user-ben", null, START);
  assert.equal((await pro("user-ben")).pro, true);

  // A role is no payment: cancelling a membership that gave nothing leaves no paid time behind.
  await app.store.setRole("user-cy", "admin", START);
  patreon.join("cy", START);
  patreon.change("cy", { patron_status: "former_patron", last_charge_status: "Paid" });
  await connectMember(app, "user-cy", "code-cy");
  await app.store.setRole("user-cy", null, START);
  assert.equal((await pro("user-cy")).pro, false);
});

test("someone who cancelled before connecting keeps the time they paid for", async () => {
  const { app, patreon, pro } = await setUp();
  patreon.join("ana", START);
  patreon.cancel("ana");
  await connectMember(app, "user-ana", "code-ana");
  assert.equal((await pro("user-ana")).pro, false, "another tier is for sale, so it may have been that one");
  await app.store.changeCatalog((catalog) => ({ ...catalog, tiers: catalog.tiers.filter((tier) => catalog.proTierIds.includes(tier.id)) }));
  await connectMember(app, "user-ana", "code-ana");
  assert.deepEqual(await pro("user-ana"), { pro: true, until: addMonths(START, 1) });
  patreon.change("ana", { last_charge_status: "Refunded" });
  await connectMember(app, "user-ana", "code-ana");
  assert.equal((await pro("user-ana")).pro, false);
});

test("the site's own keys are renewed in time and stored locked", async () => {
  const { app, patreon, clock, bucket } = await setUp();
  patreon.join("ana", START);
  await connectMember(app, "user-ana", "code-ana");
  clock.now += 28 * DAY;
  await checkEveryone(app);
  assert.equal(patreon.renewals, 1);
  const stored = new TextDecoder().decode(bucket.files.get("pro/owner")!.bytes);
  assert.ok(!stored.includes("token-"));
  assert.equal(unseal("another-secret-0123456789", stored), null);
});

test("a yearly member who cancels keeps the year", () => {
  assert.equal(new Date(addMonths(Date.parse("2027-01-31T10:00:00Z"), 1)).toISOString(), "2027-02-28T10:00:00.000Z");
  assert.equal(new Date(addMonths(Date.parse("2027-03-05T10:00:00Z"), 12)).toISOString(), "2028-03-05T10:00:00.000Z");
});

test("a file link works for its own file and until its time, no further", () => {
  const query = (text: string) => new URLSearchParams(text);
  const link = signFile(SECRET, "abc/full", START + 1000);
  assert.equal(fileSignatureOk(SECRET, "abc/full", query(link), START), true);
  assert.equal(fileSignatureOk(SECRET, "abd/full", query(link), START), false);
  assert.equal(fileSignatureOk(SECRET, "abc/full", query(link), START + 1001), false);
  assert.equal(fileSignatureOk(SECRET, "abc/full", query(link.replace(/e=\d+/, `e=${START * 2}`)), START), false);
  assert.equal(fileSignatureOk(SECRET, "abc/full", query(""), START), false);
});

test("an answer from Patreon only finishes the visit that asked for it", () => {
  const step = { userId: "user-ana", as: "member" as const, nonce: "n-1", expires: START + 1000 };
  const packed = packStep(SECRET, step);
  assert.deepEqual(openStep(SECRET, packed, "n-1", START), step);
  assert.equal(openStep(SECRET, packed, "n-2", START), null, "another browser");
  assert.equal(openStep(SECRET, packed, "", START), null);
  assert.equal(openStep(SECRET, packed, "n-1", START + 1001), null, "too late");
  const forged = `${Buffer.from(JSON.stringify({ ...step, as: "owner" })).toString("base64url")}.${packed.split(".")[1]}`;
  assert.equal(openStep(SECRET, forged, "n-1", START), null);
});

test("two admins saving at once both keep their change", async () => {
  const { app } = await setUp();
  await Promise.all([
    app.store.changeCatalog((catalog) => ({ ...catalog, price: "$4 a month" })),
    app.store.changeCatalog((catalog) => ({ ...catalog, open: true })),
  ]);
  const catalog = await app.store.catalog();
  assert.deepEqual([catalog.price, catalog.open], ["$4 a month", true]);
  assert.equal(seal(SECRET, 1) === seal(SECRET, 1), false);
});

test("wrong keys are noticed before anyone is sent to Patreon", async () => {
  const id = `-${"a1B2".repeat(12)}`;
  const good = { clientId: id, clientSecret: "c3D4_".repeat(10) };
  assert.equal(keyFault(good), null);
  assert.equal(keyFault({ ...good, clientSecret: id }), "same");
  assert.equal(keyFault({ ...good, clientId: id.slice(0, 12) }), "short");
  assert.equal(keyFault({ ...good, clientId: `${id} ${id}` }), "chars");
  const app = (answer: () => Promise<Response>) => ({ ...good, site: "https://mrwallpaper.org", fetch: answer }) as unknown as PatreonApp;
  assert.equal(await keysRefused(app(async () => Response.json({ error: "invalid_client" }, { status: 401 }))), true);
  assert.equal(await keysRefused(app(async () => Response.json({ error: "invalid_grant" }, { status: 400 }))), false);
  assert.equal(await keysRefused(app(async () => new Response("down", { status: 503 }))), false);
  assert.equal(await keysRefused(app(() => Promise.reject(new Error("offline")))), false);
});
