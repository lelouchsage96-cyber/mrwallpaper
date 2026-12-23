import assert from "node:assert/strict";
import { test } from "node:test";
import { HOLIDAY_BOOT, holidayLook, isChristmasItem, nextHolidayChange, ringNeighbors } from "./holiday.ts";

const at = (iso: string) => Date.parse(iso);
const MOMENTS: Array<[string, string, string | null]> = [
  ["today", "2026-12-23T13:00:00+05:45", "christmas"],
  ["Christmas night in Nepal", "2026-12-25T23:59:59+05:45", "christmas"],
  ["the 26th begins in Nepal", "2026-12-26T00:00:00+05:45", "newyear"],
  ["same moment written in UTC", "2026-12-25T18:15:00Z", "newyear"],
  ["last second of January 3", "2027-01-03T23:59:59+05:45", "newyear"],
  ["January 4 begins in Nepal", "2027-01-04T00:00:00+05:45", null],
  ["next December", "2027-12-20T12:00:00+05:45", null],
];

test("each look starts and ends at midnight Nepal time", () => {
  for (const [name, iso, look] of MOMENTS) assert.equal(holidayLook(at(iso)), look, name);
});

test("the next change is the 26th, then January 4, then none", () => {
  assert.equal(nextHolidayChange(at("2026-12-24T12:00:00Z")), at("2026-12-25T18:15:00Z"));
  assert.equal(nextHolidayChange(at("2026-12-30T12:00:00Z")), at("2027-01-03T18:15:00Z"));
  assert.equal(nextHolidayChange(at("2027-01-05T00:00:00Z")), null);
});

test("the script in the page picks the same look as the code", () => {
  for (const [name, iso, look] of MOMENTS) {
    let seen: string | null = null;
    const document = { documentElement: { setAttribute: (_: string, value: string) => (seen = value) } };
    const FakeDate = { now: () => at(iso) };
    new Function("document", "Date", HOLIDAY_BOOT)(document, FakeDate);
    assert.equal(seen, look, name);
  }
});

test("a build without the preview switch has no trace of it", () => {
  assert.ok(!HOLIDAY_BOOT.includes("sessionStorage"));
});

test("Christmas items are found by title or tag", () => {
  assert.ok(isChristmasItem({ title: "Tom and Jerry Christmas Tree", tags: [] }));
  assert.ok(isChristmasItem({ title: "Santa Hat Cartoon on Red", tags: ["Red Christmas phone wallpaper"] }));
  assert.ok(!isChristmasItem({ title: "Mount Fuji Reflected in a Lake", tags: ["snow capped mountain"] }));
});

test("swiping visits every Christmas wallpaper once, then starts again", () => {
  const items = ["a", "b", "c", "d"].map((id) => ({ id }));
  const seen: string[] = [];
  let id = "a";
  for (let i = 0; i < items.length; i += 1) {
    seen.push(id);
    const next = ringNeighbors(items, id)!.next.id;
    assert.equal(ringNeighbors(items, next)!.previous.id, id);
    id = next;
  }
  assert.deepEqual(seen, ["a", "b", "c", "d"]);
  assert.equal(id, "a");
  // A tablet wallpaper is not in the phone list, but still leads into it.
  assert.equal(ringNeighbors(items, "tablet")!.next.id, "a");
  assert.equal(ringNeighbors([{ id: "a" }], "a"), null);
});
