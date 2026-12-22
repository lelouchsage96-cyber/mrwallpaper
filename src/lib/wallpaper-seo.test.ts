import assert from "node:assert/strict";
import test from "node:test";
import { buildWallpaperSeoFields, normalizeTag } from "./wallpaper-seo.ts";

test("SEO title stays aligned with the visible wallpaper title", () => {
  const seo = buildWallpaperSeoFields({
    title: "Ascending Angel Statue Dark Wallpaper",
    description: "A monochrome angel statue against a dark background.",
    primaryKeyword: "ascending angel statue phone wallpaper",
  });
  assert.equal(seo.seoTitle, "Ascending Angel Statue Dark Wallpaper | MrWallpaper");
  assert.equal(seo.primaryKeyword, "ascending angel statue phone wallpaper");
});

test("SEO title adds a useful wallpaper descriptor when the H1 needs one", () => {
  const seo = buildWallpaperSeoFields({
    title: "Hebrews 13:8 Jesus Christ Quote",
    description: "A light Christian design featuring Hebrews 13:8 with praying hands artwork.",
    primaryKeyword: "Hebrews 13:8 Jesus Christ quote phone wallpaper",
  });
  assert.equal(seo.seoTitle, "Hebrews 13:8 Jesus Christ Quote Phone Wallpaper | MrWallpaper");
});

test("SEO title preserves apostrophes instead of producing It'S", () => {
  const seo = buildWallpaperSeoFields({
    title: "It's Never Luck It's Always God Wallpaper",
    description: "A motivational Christian wallpaper with dark green lettering on white.",
    primaryKeyword: "it's never luck it's always god phone wallpaper",
  });
  assert.equal(seo.seoTitle, "It's Never Luck It's Always God Wallpaper | MrWallpaper");
});


test("long SEO titles preserve the complete H1 instead of cutting a final word", () => {
  const seo = buildWallpaperSeoFields({
    title: "Blindfolded Classical Statue with Golden Sunburst Crown",
    description: "A monochrome statue wears a blindfold and golden sunburst crown against a cloudy background.",
    primaryKeyword: "blindfolded classical statue phone wallpaper",
  });
  assert.equal(
    seo.seoTitle,
    "Blindfolded Classical Statue with Golden Sunburst Crown | MrWallpaper",
  );
});

test("SEO descriptions never cut a sentence at the preferred length", () => {
  // The first sentence ends before the 95-character floor, so it is too thin to stand
  // alone; the complete two-sentence description (under the 280 cap) is kept instead.
  const description =
    "A rubber duck wearing sunglasses floats through a dark stormy ocean filled with sharp fins. The wallpaper includes a motivational quote about staying calm when things get tense.";
  const seo = buildWallpaperSeoFields({
    title: "Chill Bro Rubber Duck Ocean Wallpaper",
    description,
    primaryKeyword: "chill bro rubber duck ocean wallpaper",
  });
  assert.equal(seo.seoDescription, description);
});

test("long descriptions end on the last complete sentence past the floor", () => {
  const first =
    "A soft blue phone background featuring the word Jesus in bold rounded lettering over a light gradient.";
  const seo = buildWallpaperSeoFields({
    title: "Jesus Blue Gradient Wallpaper",
    description: `${first} The calm palette and generous spacing suit a simple, faith-inspired home or lock screen.`,
    primaryKeyword: "jesus blue gradient phone wallpaper",
  });
  assert.equal(seo.seoDescription, first);
});

test("a single complete description is preserved rather than cut mid-sentence", () => {
  const description =
    "A detailed vertical phone wallpaper showing a human skeleton anatomy model against a neutral gray background with raised hand, exposed ribs, and subtle red muscle markings.";
  const seo = buildWallpaperSeoFields({
    title: "Skeleton Anatomy Phone Wallpaper",
    description,
    primaryKeyword: "skeleton anatomy phone wallpaper",
  });
  assert.equal(seo.seoDescription, description);
});

test("tag limits preserve complete words", () => {
  assert.equal(normalizeTag("classical sculpture wallpaper with dramatic shadows"), "classical sculpture wallpaper with");
  assert.equal(normalizeTag("monochrome statue wallpaper"), "monochrome statue wallpaper");
});

test("stored titles that never say what the page is get the word added", async () => {
  const { withKindInTitle } = await import("./wallpaper-seo.ts");
  assert.equal(withKindInTitle("Bound in the Void | MrWallpaper", "wallpaper", "phone"), "Bound in the Void Phone Wallpaper | MrWallpaper");
  assert.equal(withKindInTitle("Sleeping Snoopy | MrWallpaper", "wallpaper", "tablet"), "Sleeping Snoopy iPad Wallpaper | MrWallpaper");
  assert.equal(withKindInTitle("I Do What I Love | MrWallpaper", "wallpaper", "both"), "I Do What I Love Wallpaper | MrWallpaper");
  assert.equal(withKindInTitle("Dark Angel | MrWallpaper", "banner"), "Dark Angel TikTok Banner | MrWallpaper");
  assert.equal(withKindInTitle("Cat | MrWallpaper", "pfp"), "Cat PFP | MrWallpaper");
  const long = withKindInTitle("Arnold B\u00f6cklin Self-Portrait with Death Playing the Fiddle | MrWallpaper", "wallpaper", "phone");
  assert.match(long, /Wallpaper$/);
  assert.ok(long.length <= 75);
});

test("titles that already say it stay as they are", async () => {
  const { withKindInTitle } = await import("./wallpaper-seo.ts");
  for (const title of ["Red Car Wallpaper | MrWallpaper", "Moon Lock Screen | MrWallpaper", "Calm Backgrounds"]) {
    assert.equal(withKindInTitle(title, "wallpaper", "phone"), title);
  }
  assert.equal(withKindInTitle("Anime Girl PFP | MrWallpaper", "pfp"), "Anime Girl PFP | MrWallpaper");
});
