import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { PRIVATE_ADDRESS_SCRIPT, publicAddress } from "./private-address.ts";

function open(address: string, opts: { storageFull?: boolean } = {}) {
  const location = new URL(address);
  const kept = new Map<string, string>();
  const window: { __mwResetToken?: string } = {};
  const sandbox = {
    window,
    URL,
    location,
    sessionStorage: {
      setItem: (key: string, value: string) => {
        if (opts.storageFull) throw new Error("QuotaExceededError");
        kept.set(key, value);
      },
    },
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, next: string) => {
        location.href = new URL(next, location.href).href;
      },
    },
  };
  vm.runInNewContext(PRIVATE_ADDRESS_SCRIPT, sandbox);
  return { address: location.href, token: window.__mwResetToken, kept: [...kept.values()] };
}

test("a reset link loses its token before Google's script runs, and the page still has it", () => {
  const page = open("https://mrwallpaper.org/reset-password?token=abc123&utm_source=mail");
  assert.equal(page.address, "https://mrwallpaper.org/reset-password?utm_source=mail");
  assert.equal(page.token, "abc123");
  assert.deepEqual(page.kept, ["abc123"]);
});

test("the token also goes when nothing can be stored, or with a slash at the end", () => {
  assert.equal(open("https://mrwallpaper.org/reset-password?token=abc", { storageFull: true }).address, "https://mrwallpaper.org/reset-password");
  assert.equal(open("https://mrwallpaper.org/reset-password?token=abc", { storageFull: true }).token, "abc");
  assert.equal(open("https://mrwallpaper.org/reset-password/?token=abc").address, "https://mrwallpaper.org/reset-password/");
});

test("every other address is left alone", () => {
  for (const address of [
    "https://mrwallpaper.org/reset-password?error=INVALID_TOKEN",
    "https://mrwallpaper.org/app/explore?q=red%20car&sort=latest#top",
    "https://mrwallpaper.org/wallpapers?token=x",
  ]) {
    assert.equal(open(address).address, address);
  }
});

test("visit counting keeps utm tags, searches and filters exactly as they were", () => {
  const address = "https://mrwallpaper.org/wallpapers?q=red%20car&page=2&utm_source=threads&utm_medium=social#top";
  assert.deepEqual(publicAddress(address), {
    location: address,
    path: "/wallpapers?q=red%20car&page=2&utm_source=threads&utm_medium=social",
  });
});

test("private values never go to visit counting", () => {
  assert.deepEqual(publicAddress("https://mrwallpaper.org/reset-password?token=abc&utm_source=mail"), {
    location: "https://mrwallpaper.org/reset-password?utm_source=mail",
    path: "/reset-password?utm_source=mail",
  });
  assert.equal(publicAddress("https://mrwallpaper.org/create?d=SGVsbG8&format=tablet").location, "https://mrwallpaper.org/create?format=tablet");
});
