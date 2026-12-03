import { HOME_PATH } from "./brand.ts";

/**
 * Which part of the site a page belongs to. Every link, tab and search box
 * that behaves differently by context decides it here, so the nav, the search
 * bar and the back links can never disagree about where you are.
 */
export type SiteSection = "app" | "wallpapers" | "pfps" | "banners" | "other";

function under(pathname: string, ...prefixes: string[]) {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function siteSectionFor(pathname: string): SiteSection {
  if (under(pathname, "/app")) return "app";
  if (under(pathname, "/wallpapers", "/wallpaper")) return "wallpapers";
  if (under(pathname, "/pfps", "/pfp")) return "pfps";
  if (under(pathname, "/banners", "/banner")) return "banners";
  return "other";
}

/** Which catalogue the search bar searches on this page. */
export type SearchMode = "wallpaper" | "pfp" | "banner";

export function searchModeFor(pathname: string): SearchMode {
  const section = siteSectionFor(pathname);
  if (section === "pfps") return "pfp";
  if (section === "banners") return "banner";
  return "wallpaper";
}

/**
 * Where a wallpaper search from the top bar lands. Inside the app it opens
 * the app's Explore; everywhere else it opens the public, crawlable catalogue
 * search, which has the same filters and keeps visitors on public pages.
 */
export function wallpaperSearchTarget(pathname: string): "/app/explore" | "/wallpapers" {
  return siteSectionFor(pathname) === "app" ? "/app/explore" : "/wallpapers";
}

export type NavTarget = "/app" | "/app/explore" | "/pfps" | "/app/favorites" | "/app/profile" | "/banners";

/**
 * Where a main-nav item leads from this page.
 *
 * Home always opens the app home. Explore opens /app/explore, except on the
 * public wallpaper catalogue pages, where it stays on /wallpapers so search
 * engines keep a crawlable path through the catalogue.
 */
export function navHref(pathname: string, target: NavTarget): string {
  if (target === "/app") return HOME_PATH;
  if (target === "/app/explore" && siteSectionFor(pathname) === "wallpapers") return "/wallpapers";
  return target;
}

/** Whether a main-nav item is the current tab on this page. */
export function isNavActive(pathname: string, target: NavTarget): boolean {
  const section = siteSectionFor(pathname);
  switch (target) {
    case "/app":
      return pathname === HOME_PATH;
    case "/app/explore":
      return section === "wallpapers" || under(pathname, "/app/explore");
    case "/pfps":
      return section === "pfps";
    case "/banners":
      return section === "banners";
    default:
      return under(pathname, target);
  }
}
