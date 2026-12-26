import assert from "node:assert/strict";
import { test } from "node:test";
import { parseQuickTools } from "./quick-tools.ts";

const tool = { href: "/private/", label: "A", hint: "B" };

test("a stored link can only point inside this site", () => {
  const keep = (href: string) => parseQuickTools(JSON.stringify({ userId: "u", tools: [{ ...tool, href }] }))?.tools.length;
  assert.equal(keep("/private/"), 1);
  for (const bad of ["//evil.example", "https://evil.example", "javascript:alert(1)", "/\\evil.example", "/"]) assert.equal(keep(bad), 0, bad);
  for (const raw of [null, "", "x", "[]", "{}", '{"userId":"u"}']) assert.equal(parseQuickTools(raw), null);
});
