import assert from "node:assert/strict";
import { test } from "node:test";
import { CONSENT_HEAD_SCRIPT, resolveConsent, timeZoneNeedsOptIn } from "./consent.ts";

test("European and EEA island time zones must opt in", () => {
  for (const tz of ["Europe/Berlin", "Europe/London", "Europe/Zurich", "Atlantic/Canary", "Atlantic/Reykjavik", "Arctic/Longyearbyen"]) {
    assert.equal(timeZoneNeedsOptIn(tz), true, tz);
  }
  for (const tz of ["Asia/Kathmandu", "America/New_York", "Asia/Jakarta", "Africa/Lagos", "Atlantic/Bermuda", "", undefined]) {
    assert.equal(timeZoneNeedsOptIn(tz), false, String(tz));
  }
});

test("privacy signals always deny, stored choice wins, otherwise region default", () => {
  const base = { stored: null, timeZone: "Asia/Kathmandu", doNotTrack: false, globalPrivacyControl: false };
  assert.equal(resolveConsent(base), "granted");
  assert.equal(resolveConsent({ ...base, timeZone: "Europe/Paris" }), "pending");
  assert.equal(resolveConsent({ ...base, timeZone: "Europe/Paris", stored: "granted" }), "granted");
  assert.equal(resolveConsent({ ...base, stored: "denied" }), "denied");
  assert.equal(resolveConsent({ ...base, doNotTrack: true, stored: "granted" }), "denied");
  assert.equal(resolveConsent({ ...base, globalPrivacyControl: true }), "denied");
  assert.equal(resolveConsent({ ...base, stored: "junk" }), "granted");
});

function runHeadScript(env: { stored?: string | null; timeZone: string; dnt?: string; gpc?: boolean }) {
  const dataLayer: unknown[][] = [];
  const g: Record<string, unknown> = {
    localStorage: { getItem: () => env.stored ?? null },
    navigator: { doNotTrack: env.dnt ?? null, globalPrivacyControl: env.gpc ?? false },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: env.timeZone }) }) },
  };
  g.window = g;
  g.dataLayer = dataLayer;
  const fn = new Function("window", "localStorage", "navigator", "Intl", "dataLayer", `var gtag; ${CONSENT_HEAD_SCRIPT.replace(/window\.gtag/g, "gtag")}`);
  // The script assigns window.dataLayer / window.gtag; emulate with closures.
  fn(g, g.localStorage, g.navigator, g.Intl, dataLayer);
  const call = dataLayer.find((args) => (args as unknown[])[0] === "consent") as unknown[] | undefined;
  return (call?.[2] as { analytics_storage: string; ad_storage: string }) ?? null;
}

test("head script matches the TypeScript rules", () => {
  assert.equal(runHeadScript({ timeZone: "Asia/Kathmandu" })?.analytics_storage, "granted");
  assert.equal(runHeadScript({ timeZone: "Europe/Madrid" })?.analytics_storage, "denied");
  assert.equal(runHeadScript({ timeZone: "Europe/Madrid", stored: "granted" })?.analytics_storage, "granted");
  assert.equal(runHeadScript({ timeZone: "Asia/Kathmandu", dnt: "1" })?.analytics_storage, "denied");
  assert.equal(runHeadScript({ timeZone: "Asia/Kathmandu", gpc: true })?.analytics_storage, "denied");
  assert.equal(runHeadScript({ timeZone: "Asia/Kathmandu" })?.ad_storage, "denied");
});
