import { brand } from "@/lib/brand";
import type { DeviceType } from "@/lib/device";
import { buildWallpaperSeoFields, withKindInTitle } from "@/lib/wallpaper-seo";

export const SITE_URL = brand.shareBaseUrl.replace(/\/$/, "");
export const PAGE_SIZE = 24;

const INDEX_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
const WEBSITE_ID = `${SITE_URL}/#website`;
const ORGANIZATION_ID = `${SITE_URL}/#organization`;

export type SeoPage = {
  title: string;
  description: string;
  path: string;
  image?: string;
  imageAlt?: string;
  robots?: string;
  jsonLd?: unknown[];
  noindex?: boolean;
  prev?: string;
  next?: string;
  /** The page's main picture, fetched first so it shows sooner. */
  preloadImage?: string;
};

export function absUrl(path: string): string {
  if (!path) return SITE_URL;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Strip tracking params; keep crawlable pagination (`?page=n`). */
export function canonicalPath(path: string): string {
  const [rawPath, rawQuery] = (path || "/").split("?");
  let clean = (rawPath || "/").split("#")[0] || "/";
  if (clean.length > 1 && clean.endsWith("/")) clean = clean.slice(0, -1);
  if (!rawQuery) return clean || "/";
  const params = new URLSearchParams(rawQuery);
  const page = params.get("page");
  if (page && Number(page) > 1) return `${clean}?page=${Number(page)}`;
  return clean || "/";
}

export function slugify(input: string, fallback = "wallpaper"): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return slug || fallback;
}

export function wallpaperPath(slug: string | null | undefined): string {
  const safeSlug = typeof slug === "string" ? slug.trim() : "";
  if (!safeSlug || safeSlug === "null" || safeSlug === "undefined") return "/wallpapers";
  return `/wallpaper/${safeSlug}`;
}

export function categoryPath(slug: string): string {
  return `/wallpapers/${slug}`;
}

export function pfpPath(slug: string | null | undefined): string {
  const safeSlug = typeof slug === "string" ? slug.trim() : "";
  if (!safeSlug || safeSlug === "null" || safeSlug === "undefined") return "/pfps";
  return `/pfp/${safeSlug}`;
}

export function pfpCategoryPath(slug: string): string {
  return `/pfps/${slug}`;
}

export function bannerPath(slug: string | null | undefined): string {
  const safeSlug = typeof slug === "string" ? slug.trim() : "";
  if (!safeSlug || safeSlug === "null" || safeSlug === "undefined") return "/banners";
  return `/banner/${safeSlug}`;
}

export function bannerCategoryPath(slug: string): string {
  return `/banners/${slug}`;
}

function normalizeMetaText(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

/** Keep generated titles concise without cutting a word or brand name in half. */
function truncateAtWord(input: string, maxLength: number): string {
  const text = normalizeMetaText(input);
  if (text.length <= maxLength) return text;

  const available = Math.max(1, maxLength - 1);
  const clipped = text.slice(0, available);
  const lastBoundary = Math.max(
    clipped.lastIndexOf(" "),
    clipped.lastIndexOf("–"),
    clipped.lastIndexOf("—"),
    clipped.lastIndexOf(","),
    clipped.lastIndexOf("."),
  );
  const safe = (lastBoundary >= Math.floor(available * 0.65) ? clipped.slice(0, lastBoundary) : clipped).trimEnd();
  return `${safe}…`;
}

function firstTitleThatFits(candidates: string[], maxLength = 75): string {
  for (const candidate of candidates) {
    const clean = normalizeMetaText(candidate);
    if (clean.length <= maxLength) return clean;
  }
  return truncateAtWord(candidates[candidates.length - 1] || brand.name, maxLength);
}

function looksMachineGeneratedAlt(input: string): boolean {
  const text = normalizeMetaText(input);
  if (!text) return true;
  const tokens = text.split(/\s+/);
  return tokens.some((token) => token.length >= 18 && /^[a-z0-9_-]+$/i.test(token));
}

export function wallpaperAlt(opts: {
  title: string;
  categoryName?: string;
  deviceType?: DeviceType;
  altText?: string | null;
}): string {
  const customAlt = opts.altText ? normalizeMetaText(opts.altText) : "";
  if (customAlt && !looksMachineGeneratedAlt(customAlt)) return customAlt;
  const device =
    opts.deviceType === "tablet"
      ? "iPad wallpaper"
      : opts.deviceType === "both"
        ? "phone and tablet wallpaper"
        : "phone wallpaper";
  const cat = opts.categoryName ? ` in ${opts.categoryName}` : "";
  return normalizeMetaText(`${opts.title} ${device}${cat}`);
}

export function pfpAlt(opts: {
  title: string;
  categoryName?: string;
  altText?: string | null;
}): string {
  const customAlt = opts.altText ? normalizeMetaText(opts.altText) : "";
  if (customAlt && !looksMachineGeneratedAlt(customAlt)) return customAlt;
  const category = opts.categoryName ? ` in ${opts.categoryName}` : "";
  return normalizeMetaText(`${opts.title} profile picture${category}`);
}

/**
 * Stored SEO titles were generated with "| Mr Wallpapers", while every other page,
 * og:site_name and the WebSite/Organization JSON-LD use brand.name. Mixed suffixes
 * make it harder for Google to settle on one site name, so the stored suffix is
 * normalized at render time instead of rewriting 1,100 database rows.
 */
export function withBrandSuffix(title: string): string {
  return title.replace(/\s*\|\s*Mr\.?\s*Wallpapers?\s*$/i, ` | ${brand.name}`);
}

export function pfpMeta(opts: {
  title: string;
  categoryName: string;
  description?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  primaryKeyword?: string | null;
}): { title: string; description: string } {
  const cleanTitle = normalizeMetaText(opts.title).replace(/^title\s*:\s*/i, "");
  const primaryKeyword = opts.primaryKeyword ? normalizeMetaText(opts.primaryKeyword) : "";
  const title = opts.seoTitle?.trim()
    ? withKindInTitle(withBrandSuffix(normalizeMetaText(opts.seoTitle)), "pfp")
    : firstTitleThatFits([
        `${cleanTitle} PFP | ${brand.name}`,
        `${cleanTitle} Profile Picture | ${brand.name}`,
        `${cleanTitle} PFP`,
        cleanTitle,
      ]);
  const extra = opts.description?.trim();
  const description = opts.seoDescription?.trim()
    ? normalizeMetaText(opts.seoDescription)
    : extra
      ? normalizeMetaText(extra)
      : primaryKeyword
        ? `Download ${cleanTitle}, a free ${primaryKeyword} profile picture for TikTok, Instagram, Discord and more from ${brand.name}.`
        : `Download ${cleanTitle}, a free ${opts.categoryName.toLowerCase()} PFP for TikTok, Instagram, Discord and more from ${brand.name}.`;
  return { title, description };
}

export function wallpaperMeta(opts: {
  title: string;
  categoryName: string;
  deviceType: DeviceType;
  description?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  primaryKeyword?: string | null;
}): { title: string; description: string } {
  const device =
    opts.deviceType === "tablet"
      ? "iPad wallpaper"
      : opts.deviceType === "both"
        ? "phone and tablet wallpaper"
        : "phone wallpaper";
  const cleanTitle = normalizeMetaText(opts.title).replace(/^title\s*:\s*/i, "");
  const primaryKeyword = opts.primaryKeyword ? normalizeMetaText(opts.primaryKeyword) : "";
  const generated = buildWallpaperSeoFields({ title: cleanTitle, description: opts.description || "", primaryKeyword, brandName: brand.name });
  const title = opts.seoTitle?.trim()
    ? withKindInTitle(withBrandSuffix(normalizeMetaText(opts.seoTitle)), "wallpaper", opts.deviceType)
    : firstTitleThatFits([
        generated.seoTitle,
        `${cleanTitle} – ${opts.categoryName} ${device} | ${brand.name}`,
        `${cleanTitle} ${device} | ${brand.name}`,
        `${cleanTitle} | ${brand.name}`,
        cleanTitle,
      ]);
  const extra = opts.description?.trim();
  const description = opts.seoDescription?.trim()
    ? normalizeMetaText(opts.seoDescription)
    : extra
      ? normalizeMetaText(extra)
      : primaryKeyword
        ? `Download ${cleanTitle}, a ${primaryKeyword} for iPhone, Android and iPad from ${brand.name}.`
        : `Download ${cleanTitle}, a free HD ${opts.categoryName.toLowerCase()} ${device} for iPhone, Android and iPad from ${brand.name}.`;
  return { title, description };
}

export function categoryMeta(opts: {
  name: string;
  slug: string;
  description?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  page?: number;
}): { title: string; description: string } {
  const pageBit = opts.page && opts.page > 1 ? ` – Page ${opts.page}` : "";
  const cleanName = normalizeMetaText(opts.name);
  const title = opts.seoTitle?.trim()
    ? normalizeMetaText(`${withBrandSuffix(opts.seoTitle.trim())}${pageBit}`)
    : firstTitleThatFits([
        `${cleanName} Wallpapers for iPhone, Android & iPad${pageBit} | ${brand.name}`,
        `${cleanName} Wallpapers for Phone & Tablet${pageBit} | ${brand.name}`,
        `${cleanName} Wallpapers${pageBit} | ${brand.name}`,
        `${cleanName} Wallpapers${pageBit}`,
      ]);
  const description = opts.seoDescription?.trim()
    ? normalizeMetaText(opts.seoDescription)
    : opts.description?.trim()
      ? normalizeMetaText(`${opts.description.trim()} Browse ${cleanName.toLowerCase()} wallpapers for phone and tablet.`)
      : `HD and 4K ${cleanName.toLowerCase()} wallpapers for iPhone, Android, iPad and tablets. Free downloads from ${brand.name}.`;
  return { title, description };
}

// The one-word name comes first: that search already finds the site. The spaced
// name follows, because "mr wallpaper" is the other way people look for it.
export const HOME_TITLE = "MrWallpaper – Free 4K Wallpapers & PFPs by Mr Wallpaper";
export const HOME_DESCRIPTION =
  "Mr Wallpaper has free HD & 4K wallpapers, PFPs and TikTok banners for iPhone, Android and iPad. Aesthetic, anime, motivational, Bible verse and minimal designs.";

export const DEVICE_HUBS: Record<
  string,
  { name: string; intro: string; device: "phone" | "tablet" | "all"; title: string; description: string }
> = {
  iphone: {
    name: "iPhone",
    device: "phone",
    intro:
      "Portrait plates composed for a tall iPhone lock and home screen. Quiet color, sharp type, and room for the clock.",
    title: "iPhone Wallpapers HD & 4K | MrWallpaper",
    description:
      "HD and 4K iPhone wallpapers for lock screen and home screen. Minimal, nature, aesthetic and more — free downloads.",
  },
  android: {
    name: "Android",
    device: "phone",
    intro: "High-resolution phone wallpapers that hold up on OLED Android screens. Deep blacks, calm grain, no clutter.",
    title: "Android Wallpapers HD & 4K | MrWallpaper",
    description:
      "HD and 4K Android wallpapers for AMOLED and LCD phones. Download free lock screen and home screen plates.",
  },
  ipad: {
    name: "iPad",
    device: "tablet",
    intro: "Wider plates for iPad lock and home. Landscape and portrait, still enough for widgets and Split View.",
    title: "iPad Wallpapers HD & 4K | MrWallpaper",
    description: "HD and 4K iPad wallpapers for portrait and landscape. Free downloads for iPad and iPad Pro.",
  },
  tablet: {
    name: "Tablet",
    device: "tablet",
    intro: "Tablet-first wallpapers with room for a larger clock, dock, and widgets. Phone crops stay in the phone catalog.",
    title: "Tablet Wallpapers HD & 4K | MrWallpaper",
    description: "HD and 4K tablet wallpapers for iPad and Android tablets. Free landscape and portrait downloads.",
  },
  all: {
    name: "All",
    device: "all",
    intro: "Every HD and 4K plate in the catalog — phone and tablet, lock and home.",
    title: "All Wallpapers HD & 4K | MrWallpaper",
    description: "Browse every wallpaper on MrWallpaper. Free HD and 4K downloads for iPhone, Android, iPad and tablets.",
  },
};

export function pageHead(page: SeoPage) {
  const canonical = canonicalPath(page.path);
  const url = absUrl(canonical);
  const image = absUrl(page.image || "/og-v2.jpg");
  const isAppRoute = canonical === "/app" || canonical.startsWith("/app/");
  const robots = page.noindex
    ? "noindex, nofollow"
    : page.robots === "noindex" || isAppRoute
      ? "noindex, follow"
      : INDEX_ROBOTS;
  const jsonLd = page.jsonLd ?? [];
  const links: Array<Record<string, string>> = [{ rel: "canonical", href: url }];
  if (page.prev) links.push({ rel: "prev", href: absUrl(canonicalPath(page.prev)) });
  if (page.next) links.push({ rel: "next", href: absUrl(canonicalPath(page.next)) });
  if (page.preloadImage) {
    links.push({ rel: "preload", as: "image", href: page.preloadImage, fetchPriority: "high" });
  }
  const imageDimensions = !page.image || page.image === "/og-v2.jpg"
    ? [
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
      ]
    : [];
  return {
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { name: "robots", content: robots },
      { name: "googlebot", content: robots },
      { property: "og:site_name", content: brand.name },
      { property: "og:type", content: "website" },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { property: "og:url", content: url },
      { property: "og:image", content: image },
      { property: "og:image:alt", content: page.imageAlt || page.title },
      ...imageDimensions,
      { property: "og:locale", content: "en_US" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: page.title },
      { name: "twitter:description", content: page.description },
      { name: "twitter:image", content: image },
      { name: "twitter:image:alt", content: page.imageAlt || page.title },
    ],
    links,
    scripts: jsonLd.map((block) => ({
      type: "application/ld+json",
      children: JSON.stringify(block),
    })),
  };
}

export function noindexHead(title: string, path = "/") {
  return pageHead({
    title,
    description: brand.positioning,
    path,
    noindex: true,
  });
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: brand.name,
    alternateName: [brand.spacedName, "Mr. Wallpaper", "mrwallpaper.org"],
    url: `${SITE_URL}/`,
    description: HOME_DESCRIPTION,
    publisher: { "@id": ORGANIZATION_ID },
  };
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: brand.name,
    alternateName: [brand.spacedName, "Mr. Wallpaper", "mrwallpaper.org"],
    url: `${SITE_URL}/`,
    logo: {
      "@type": "ImageObject",
      url: absUrl("/icon-512.png"),
      width: 512,
      height: 512,
    },
    sameAs: Object.values(brand.social),
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absUrl(item.path),
    })),
  };
}

export function collectionPageJsonLd(opts: { name: string; description: string; path: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${absUrl(opts.path)}#collection`,
    name: opts.name,
    description: opts.description,
    url: absUrl(opts.path),
    isPartOf: { "@id": WEBSITE_ID },
  };
}

export function imageObjectJsonLd(opts: {
  title: string;
  description: string;
  image: string;
  path: string;
  width?: number;
  height?: number;
}) {
  const pageUrl = absUrl(opts.path);
  return {
    "@context": "https://schema.org",
    "@type": "ImageObject",
    "@id": `${pageUrl}#primaryimage`,
    name: opts.title,
    caption: opts.title,
    description: opts.description,
    contentUrl: absUrl(opts.image),
    url: pageUrl,
    mainEntityOfPage: pageUrl,
    representativeOfPage: true,
    ...(opts.width ? { width: opts.width } : {}),
    ...(opts.height ? { height: opts.height } : {}),
  };
}

export function itemListJsonLd(opts: { name: string; path: string; items: { name: string; path: string }[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: opts.name,
    url: absUrl(opts.path),
    itemListElement: opts.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absUrl(item.path),
    })),
  };
}

