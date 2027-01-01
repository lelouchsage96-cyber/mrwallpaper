import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_CATALOG, type ProItem } from "./catalog.ts";
import { MAX_NAMING_PICTURES, namingPrompt, readNames, toShow, withNames } from "./naming.ts";

const item = (id: string, more: Partial<ProItem> = {}): ProItem => ({
  id, title: id, width: 1080, height: 1920, bytes: 1, mime: "image/jpeg", blur: "", addedAt: 1, ...more,
});
const from = { wallpaperId: "w", path: "/x", files: [], moved: true };

test("designs still called after their file are shown first, and never more than fit", () => {
  const named = Array.from({ length: 20 }, (_, index) => item(`n${index}`, { named: true }));
  const shown = toShow([...named, item("one"), item("two"), item("gallery", { from })]);
  assert.equal(shown.length, MAX_NAMING_PICTURES);
  assert.deepEqual(shown.slice(0, 2).map(({ id }) => id), ["one", "two"]);
  assert.equal(new Set(shown.map(({ id }) => id)).size, MAX_NAMING_PICTURES);
  assert.deepEqual(toShow([item("one")]).map(({ id }) => id), ["one"]);
});

test("an answer is held to the limits and never renames what someone named", () => {
  const shown = [item("one"), item("two", { named: true }), item("three", { from })];
  const names = readNames(
    {
      title: '"Quiet Strength"',
      about: "Bold quotes — for hard days.",
      designs: [{ number: 1, name: "Keep Going" }, { number: 2, name: "No" }, { number: 3, name: "No" }, { number: 9, name: "No" }, null],
    },
    shown,
  );
  assert.deepEqual(names, { title: "Quiet Strength", about: "Bold quotes, for hard days.", designs: { one: "Keep Going" } });
  assert.equal(readNames({ title: "", about: "Something." }, shown), null);
  assert.equal(readNames(null, shown), null);
});

test("keeping names changes that pack alone", () => {
  const pack = (id: string) => ({ id, title: "1", about: "", published: true, createdAt: 1, items: [item(`${id}a`), item(`${id}b`)] });
  const next = withNames({ ...EMPTY_CATALOG, packs: [pack("p"), pack("q")] }, "p", { title: "T", about: "A.", designs: { pa: "Keep Going", qa: "No" } });
  assert.deepEqual(next.packs[0]!.items.map(({ title, named }) => [title, named]), [["Keep Going", true], ["pb", undefined]]);
  assert.equal(next.packs[0]!.title, "T");
  assert.equal(next.packs[0]!.published, true);
  assert.deepEqual(next.packs[1], pack("q"));
});

test("the instructions carry the site's style and the names already taken", () => {
  const prompt = namingPrompt(["Night Shapes"]);
  assert.match(prompt, /BRAND VOICE/);
  assert.match(prompt, /Never identify a real person/);
  assert.match(prompt, /"Night Shapes"/);
  assert.doesNotMatch(prompt, /no premium/i);
});
