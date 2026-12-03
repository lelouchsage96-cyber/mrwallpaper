import assert from "node:assert/strict";
import { test } from "node:test";
import { isNavActive, navHref, type NavTarget, searchModeFor, siteSectionFor, wallpaperSearchTarget } from "./site-section.ts";

const PAGES = {
  appHome: "/app",
  appExplore: "/app/explore",
  appFavorites: "/app/favorites",
  catalogue: "/wallpapers",
  category: "/wallpapers/anime",
  wallpaper: "/wallpaper/neon-city",
  pfps: "/pfps",
  pfpCategory: "/pfps/anime",
  pfp: "/pfp/cool-cat",
  banners: "/banners",
  bannerCategory: "/banners/aesthetic",
  banner: "/banner/sunset",
  landing: "/",
  about: "/about",
} as const;

test("pages map to the right section", () => {
  assert.equal(siteSectionFor(PAGES.appHome), "app");
  assert.equal(siteSectionFor(PAGES.appExplore), "app");
  assert.equal(siteSectionFor(PAGES.catalogue), "wallpapers");
  assert.equal(siteSectionFor(PAGES.wallpaper), "wallpapers");
  assert.equal(siteSectionFor(PAGES.pfp), "pfps");
  assert.equal(siteSectionFor(PAGES.pfpCategory), "pfps");
  assert.equal(siteSectionFor(PAGES.banner), "banners");
  assert.equal(siteSectionFor(PAGES.landing), "other");
  assert.equal(siteSectionFor(PAGES.about), "other");
});

test("look-alike paths are not swallowed by a section", () => {
  assert.equal(siteSectionFor("/application"), "other");
  assert.equal(siteSectionFor("/pfpsx"), "other");
  assert.equal(siteSectionFor("/bannerz"), "other");
});

test("Home opens the app home from every page", () => {
  for (const page of Object.values(PAGES)) {
    assert.equal(navHref(page, "/app"), "/app", `Home from ${page}`);
  }
});

test("Explore opens the Explore page, except inside the wallpaper catalogue", () => {
  for (const page of [PAGES.catalogue, PAGES.category, PAGES.wallpaper]) {
    assert.equal(navHref(page, "/app/explore"), "/wallpapers", `Explore from ${page}`);
  }
  for (const page of [
    PAGES.appHome,
    PAGES.appFavorites,
    PAGES.pfps,
    PAGES.pfpCategory,
    PAGES.pfp,
    PAGES.banners,
    PAGES.banner,
    PAGES.landing,
    PAGES.about,
  ]) {
    assert.equal(navHref(page, "/app/explore"), "/app/explore", `Explore from ${page}`);
  }
});

test("the other tabs always open their own page", () => {
  const fixed: NavTarget[] = ["/pfps", "/app/favorites", "/app/profile", "/banners"];
  for (const page of Object.values(PAGES)) {
    for (const target of fixed) assert.equal(navHref(page, target), target, `${target} from ${page}`);
  }
});

test("exactly the right tab is highlighted", () => {
  const tabs: NavTarget[] = ["/app", "/app/explore", "/pfps", "/app/favorites", "/app/profile", "/banners"];
  const expected: Record<string, NavTarget | null> = {
    [PAGES.appHome]: "/app",
    [PAGES.appExplore]: "/app/explore",
    [PAGES.appFavorites]: "/app/favorites",
    [PAGES.catalogue]: "/app/explore",
    [PAGES.wallpaper]: "/app/explore",
    [PAGES.pfps]: "/pfps",
    [PAGES.pfp]: "/pfps",
    [PAGES.banners]: "/banners",
    [PAGES.banner]: "/banners",
    [PAGES.landing]: null,
    [PAGES.about]: null,
  };
  for (const [page, want] of Object.entries(expected)) {
    const active = tabs.filter((tab) => isNavActive(page, tab));
    assert.deepEqual(active, want ? [want] : [], `active tab on ${page}`);
  }
});

test("search searches the catalogue of the page you are on", () => {
  for (const page of [PAGES.pfps, PAGES.pfpCategory, PAGES.pfp]) assert.equal(searchModeFor(page), "pfp");
  for (const page of [PAGES.banners, PAGES.bannerCategory, PAGES.banner]) assert.equal(searchModeFor(page), "banner");
  for (const page of [PAGES.appHome, PAGES.catalogue, PAGES.wallpaper, PAGES.landing]) {
    assert.equal(searchModeFor(page), "wallpaper");
  }
});

test("top-bar wallpaper search stays public outside the app", () => {
  assert.equal(wallpaperSearchTarget("/app"), "/app/explore");
  assert.equal(wallpaperSearchTarget("/app/favorites"), "/app/explore");
  assert.equal(wallpaperSearchTarget("/"), "/wallpapers");
  assert.equal(wallpaperSearchTarget("/wallpaper/moon-glow"), "/wallpapers");
  assert.equal(wallpaperSearchTarget("/faq"), "/wallpapers");
});
