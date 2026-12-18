import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRequest } from "./wallpaper-requests.ts";

test("a normal request is tidied and kept", () => {
  const res = cleanRequest({ kind: "request", topic: "  Anime   girls ", message: "  Dark Itachi lock screens  ", email: " Me@Mail.com " });
  assert.deepEqual(res, { ok: true, topic: "Anime girls", message: "Dark Itachi lock screens", email: "me@mail.com" });
});

test("too short, bad email and link spam are refused", () => {
  assert.equal(cleanRequest({ kind: "request", message: "hi" }).ok, false);
  assert.equal(cleanRequest({ kind: "feedback", message: "Great site", email: "nope" }).ok, false);
  assert.equal(cleanRequest({ kind: "feedback", message: "buy http://a.com and http://b.com" }).ok, false);
  assert.equal(cleanRequest({ kind: "feedback", message: "Great site", email: "" }).ok, true);
});
