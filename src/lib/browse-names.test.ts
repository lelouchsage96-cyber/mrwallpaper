import assert from "node:assert/strict";
import { test } from "node:test";
import { browsePath, groupByLetter } from "./browse-names.ts";

const item = (title: string, path = `/wallpaper/${title}`) => ({ title, path });

test("names are sorted and grouped by first letter, everything else last under #", () => {
  const groups = groupByLetter([item("zoro"), item("2 Fast"), item("Ángel"), item("anime 10"), item("Anime 2"), item("“Believe”")]);
  assert.deepEqual(groups.map((g) => [g.letter, g.items.map((i) => i.title)]), [
    ["A", ["Ángel", "Anime 2", "anime 10"]],
    ["B", ["“Believe”"]],
    ["Z", ["zoro"]],
    ["#", ["2 Fast"]],
  ]);
});

test("every item with a name is listed once, a leftover Title: prefix is dropped", () => {
  const groups = groupByLetter([item("Title: Stussy Sky", "/wallpaper/a"), item("Stussy Sky", "/wallpaper/b"), item("  ", "/wallpaper/c")]);
  assert.deepEqual(groups, [
    { letter: "S", items: [{ title: "Stussy Sky", path: "/wallpaper/a" }, { title: "Stussy Sky", path: "/wallpaper/b" }] },
  ]);
});

test("paths", () => {
  assert.equal(browsePath(), "/browse");
  assert.equal(browsePath("anime"), "/browse/anime");
});
