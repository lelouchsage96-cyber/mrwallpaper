import assert from "node:assert/strict";
import { test } from "node:test";
import { hasSessionCookie, isReadOnlyStatement, snapshotEligible } from "./catalog-snapshot-policy.ts";

const req = (url: string, extra: Partial<{ method: string; cookie: string | null; authorization: string | null }> = {}) => ({
  method: "GET",
  cookie: null,
  authorization: null,
  ...extra,
  url: `https://mrwallpaper.org${url}`,
});

test("guest GETs read the snapshot", () => {
  assert.equal(snapshotEligible(req("/")), true);
  assert.equal(snapshotEligible(req("/wallpaper/neon-city")), true);
  assert.equal(snapshotEligible(req("/category/anime")), true);
  assert.equal(snapshotEligible(req("/_serverFn/abc?payload=1")), true);
  assert.equal(snapshotEligible(req("/sitemap.xml")), true);
});

test("catalog documents read the snapshot even when signed in (they render as a guest)", () => {
  const cookie = "__Secure-better-auth.session_token=abc";
  assert.equal(snapshotEligible(req("/wallpaper/neon-city", { cookie })), true);
  assert.equal(snapshotEligible(req("/", { cookie })), true);
});

test("signed-in requests, writes, admin and API stay on Neon", () => {
  const cookie = "theme=dark; __Host-grok-auth.session_token=abc";
  assert.equal(snapshotEligible(req("/_serverFn/abc", { cookie })), false);
  assert.equal(snapshotEligible(req("/category/anime", { cookie })), false);
  assert.equal(snapshotEligible(req("/_serverFn/abc", { authorization: "Bearer x" })), false);
  assert.equal(snapshotEligible(req("/_serverFn/abc", { method: "POST" })), false);
  assert.equal(snapshotEligible(req("/ops")), false);
  assert.equal(snapshotEligible(req("/ops/wallpapers")), false);
  assert.equal(snapshotEligible(req("/studio")), false);
  assert.equal(snapshotEligible(req("/api/auth/callback/google")), false);
});

test("session cookie detection", () => {
  assert.equal(hasSessionCookie(null), false);
  assert.equal(hasSessionCookie("theme=dark; consent=1"), false);
  assert.equal(hasSessionCookie("better-auth.session_token=x"), true);
  assert.equal(hasSessionCookie("a=1; __Secure-better-auth.session_token=x"), true);
  assert.equal(hasSessionCookie("better-auth.session_data=x"), false);
});

test("only reads go to the snapshot", () => {
  assert.equal(isReadOnlyStatement("select * from wallpapers"), true);
  assert.equal(isReadOnlyStatement("  with t as (select 1) select * from t"), true);
  assert.equal(isReadOnlyStatement("(select 1) union all (select 2)"), true);
  assert.equal(isReadOnlyStatement("set statement_timeout = 0"), false);
  assert.equal(isReadOnlyStatement("select updated_at from wallpapers"), true);
  assert.equal(isReadOnlyStatement("insert into downloads values ($1)"), false);
  assert.equal(isReadOnlyStatement("update wallpapers set x = 1"), false);
  assert.equal(isReadOnlyStatement("with d as (delete from x returning *) select * from d"), false);
  assert.equal(isReadOnlyStatement("select * from wallpapers for update"), false);
  assert.equal(isReadOnlyStatement("select nextval('s')"), false);
});
