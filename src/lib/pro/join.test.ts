import assert from "node:assert/strict";
import { test } from "node:test";
import { joinOffer, joinStep, JOINING_FOR, memberLine, stillJoining, tripLine, TRIPS, isTrip, type JoinFacts } from "./join.ts";

const me = (facts: Partial<JoinFacts> = {}): JoinFacts => ({ connected: true, pro: false, status: "none", ...facts });
const PRICE = "$3 a month";

test("everyone without Pro gets the step that is theirs", () => {
  assert.equal(joinStep(null, false), "new");
  assert.equal(joinStep(me({ connected: false }), false), "new");
  assert.equal(joinStep(null, true), "back");
  assert.equal(joinStep(me({ connected: false }), true), "back");
  assert.equal(joinStep(me(), false), "connected");
  assert.equal(joinStep(me(), true), "connected", "connected already, so there is nothing left to connect");
  assert.equal(joinStep(me({ status: "declined" }), false), "declined");
  assert.equal(joinStep(me({ status: "cancelled" }), false), "ended");
});

test("the main button does what helps", () => {
  const first = (step: Parameters<typeof joinOffer>[0]) => {
    const offer = joinOffer(step, PRICE);
    return offer[offer.first];
  };
  assert.equal(first("new"), "Join for $3 a month");
  assert.equal(first("back"), "I’ve joined, connect my Patreon");
  assert.equal(first("connected"), "Join for $3 a month");
  assert.equal(first("declined"), "Fix the payment on Patreon");
  assert.equal(first("ended"), "Join again for $3 a month");
  assert.match(joinOffer("new", PRICE).text, /renews each month/);
});

test("the address can't tell a stranger that they are in", () => {
  for (const trip of ["ok", "moved"] as const) {
    assert.equal(tripLine(trip, null), null);
    assert.equal(tripLine(trip, me()), null);
    assert.match(tripLine(trip, me({ pro: true, status: "active" }))!, /You’re in/);
  }
  assert.equal(tripLine("join", null), null);
  assert.equal(tripLine("join", me({ status: "declined" })), null);
  assert.ok(tripLine("join", me()));
  for (const trip of TRIPS) assert.ok(isTrip(trip));
  assert.equal(isTrip("hacked"), false);
});

test("going to join is remembered for an hour", () => {
  assert.equal(stillJoining(1_000, 1_000), true);
  assert.equal(stillJoining(1_000, 1_000 + JOINING_FOR - 1), true);
  assert.equal(stillJoining(1_000, 1_000 + JOINING_FOR), false);
  assert.equal(stillJoining(Number.NaN, 5), false);
  assert.equal(stillJoining(0, JOINING_FOR), false);
});

test("a member reads why they have Pro", () => {
  const line = (facts: Partial<Parameters<typeof memberLine>[0]>) =>
    memberLine({ until: null, status: "active", gift: false, role: null, connected: true, ...facts }, () => "Feb 1");
  assert.match(line({}), /renews each month/);
  assert.match(line({ until: 5, status: "cancelled" }), /until Feb 1/);
  assert.match(line({ gift: true }), /gift/);
  assert.match(line({ role: "admin" }), /an admin/);
  assert.match(line({ role: "moderator", gift: true }), /a moderator/);
  assert.match(line({ status: "declined" }), /didn’t go through/);
});
