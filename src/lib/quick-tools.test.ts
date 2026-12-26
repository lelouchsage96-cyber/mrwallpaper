import assert from "node:assert/strict";
import { test } from "node:test";
import { parseQuickTools, quickToolsStale } from "./quick-tools.ts";

const tool = { href: "/private/", label: "A", hint: "B" };
const HOUR = 3_600_000;

test("asks again after an hour with links, a day without, and for another account", () => {
  const now = 100 * HOUR;
  const withLinks = { userId: "u", tools: [tool], at: now - HOUR / 2 };
  assert.equal(quickToolsStale(null, "u", now), true);
  assert.equal(quickToolsStale(withLinks, "u", now), false);
  assert.equal(quickToolsStale(withLinks, "other", now), true);
  assert.equal(quickToolsStale({ ...withLinks, at: now - 2 * HOUR }, "u", now), true);
  assert.equal(quickToolsStale({ userId: "u", tools: [], at: now - 2 * HOUR }, "u", now), false);
  assert.equal(quickToolsStale({ userId: "u", tools: [], at: now - 25 * HOUR }, "u", now), true);
  assert.equal(quickToolsStale({ ...withLinks, at: now + HOUR }, "u", now), true);
});

test("a stored link can only point inside this site", () => {
  const keep = (href: string) => parseQuickTools(JSON.stringify({ userId: "u", at: 1, tools: [{ ...tool, href }] }))?.tools.length;
  assert.equal(keep("/private/"), 1);
  for (const bad of ["//evil.example", "https://evil.example", "javascript:alert(1)", "/\\evil.example", "/"]) assert.equal(keep(bad), 0, bad);
  for (const raw of [null, "", "x", "[]", "{}", '{"userId":"u","at":1}']) assert.equal(parseQuickTools(raw), null);
});
