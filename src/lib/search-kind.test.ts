import assert from "node:assert/strict";
import { test } from "node:test";
import { kindQueryHref, parseKindQuery } from "./search-kind.ts";

test("searches that name banners or PFPs are recognised", () => {
  assert.deepEqual(parseKindQuery("tiktok banner"), { kind: "banner", rest: "" });
  assert.deepEqual(parseKindQuery("TikTok"), { kind: "banner", rest: "" });
  assert.deepEqual(parseKindQuery("Tik Tok banners anime"), { kind: "banner", rest: "anime" });
  assert.deepEqual(parseKindQuery("bannière"), { kind: "banner", rest: "" });
  assert.deepEqual(parseKindQuery("dark profile background"), { kind: "banner", rest: "dark" });
  assert.deepEqual(parseKindQuery("bible verse pfp for tiktok"), { kind: "pfp", rest: "bible verse" });
  assert.deepEqual(parseKindQuery("cute profile pictures"), { kind: "pfp", rest: "cute" });
  assert.deepEqual(parseKindQuery("discord pfps"), { kind: "pfp", rest: "" });
});

test("ordinary wallpaper searches are left alone", () => {
  for (const q of ["", "anime", "bible verse", "tiktok wallpaper", "avatar", "red background", "profile", undefined]) {
    assert.equal(parseKindQuery(q), null, String(q));
  }
});

test("kind searches link to the matching section", () => {
  assert.equal(kindQueryHref({ kind: "banner", rest: "" }), "/banners");
  assert.equal(kindQueryHref({ kind: "pfp", rest: "bible verse" }), "/pfps?q=bible%20verse");
});
