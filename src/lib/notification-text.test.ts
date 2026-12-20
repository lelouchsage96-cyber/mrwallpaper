import { test } from "node:test";
import assert from "node:assert/strict";
import { tasteDigestText } from "./notification-text.ts";

test("one category reads as a specific count", () => {
  const text = tasteDigestText([{ name: "Anime", slug: "anime", n: 12 }]);
  assert.equal(text?.title, "12 new Anime wallpapers");
  assert.equal(text?.href, "/wallpapers/anime");
});

test("one wallpaper is singular", () => {
  assert.equal(tasteDigestText([{ name: "Dark", slug: "dark", n: 1 }])?.title, "1 new Dark wallpaper");
});

test("several categories add up, biggest first, at most three named", () => {
  const text = tasteDigestText([
    { name: "Aesthetic", slug: "aesthetic", n: 3 },
    { name: "Motivational / Quotes", slug: "motivational", n: 10 },
    { name: "Bible Verses", slug: "bible-verse", n: 5 },
    { name: "Animals", slug: "animals", n: 1 },
  ]);
  assert.equal(text?.title, "19 new wallpapers in categories you follow");
  assert.equal(text?.body, "10 Motivational / Quotes, 5 Bible Verses, 3 Aesthetic and 1 more category.");
  assert.equal(text?.href, "/wallpapers/motivational");
});

test("nothing new gives no notification", () => {
  assert.equal(tasteDigestText([{ name: "Anime", slug: "anime", n: 0 }]), null);
  assert.equal(tasteDigestText([]), null);
});
