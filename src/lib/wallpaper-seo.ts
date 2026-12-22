import { brand } from "./brand.ts";
const MAX_TAG_LENGTH = 40;
const PREFERRED_META_DESCRIPTION_LENGTH = 170;
const HARD_META_DESCRIPTION_LENGTH = 280;

export function trimAtWord(value: string, maxLength: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  const clipped = clean.slice(0, maxLength + 1);
  const boundary = clipped.lastIndexOf(" ");
  return (boundary >= Math.floor(maxLength * 0.6) ? clipped.slice(0, boundary) : clean.slice(0, maxLength)).trim();
}

export function normalizeTag(value: string): string {
  return trimAtWord(value.trim().toLowerCase(), MAX_TAG_LENGTH);
}

function completeMetaDescription(value: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= PREFERRED_META_DESCRIPTION_LENGTH) return clean;

  const preferred = clean.slice(0, PREFERRED_META_DESCRIPTION_LENGTH + 1);
  const sentenceMatches = [...preferred.matchAll(/[.!?](?=(?:["'”’)]|\s|$))/g)];
  const lastComplete = sentenceMatches.at(-1);
  if (lastComplete && lastComplete.index !== undefined && lastComplete.index >= 95) {
    let end = lastComplete.index + 1;
    while (end < clean.length && /["'”’)]/.test(clean[end])) end += 1;
    return clean.slice(0, end).trim();
  }

  // A complete description is more valuable than a source meta tag cut mid-sentence.
  // Upload/edit fields already cap normal descriptions at 280 characters.
  if (clean.length <= HARD_META_DESCRIPTION_LENGTH) return clean;

  const hard = clean.slice(0, HARD_META_DESCRIPTION_LENGTH + 1);
  const hardMatches = [...hard.matchAll(/[.!?](?=(?:["'”’)]|\s|$))/g)];
  const lastHardComplete = hardMatches.at(-1);
  if (lastHardComplete && lastHardComplete.index !== undefined) {
    let end = lastHardComplete.index + 1;
    while (end < clean.length && /["'”’)]/.test(clean[end])) end += 1;
    return clean.slice(0, end).trim();
  }

  return `${trimAtWord(clean, HARD_META_DESCRIPTION_LENGTH - 1)}…`;
}

function wallpaperDescriptor(title: string, keyword: string): string {
  if (/\b(?:wallpaper|background|lock screen)\b/i.test(title)) return "";
  if (/\bphone wallpaper\b/i.test(keyword)) return " Phone Wallpaper";
  if (/\bwallpaper\b/i.test(keyword)) return " Wallpaper";
  return "";
}

function bannerDescriptor(title: string): string {
  if (/\b(?:banner|header|profile background)\b/i.test(title)) return "";
  return " TikTok Banner";
}

function pfpDescriptor(title: string): string {
  if (/\b(?:pfp|profile picture|avatar|display picture)\b/i.test(title)) return "";
  return " PFP";
}

/** Search results show roughly this many characters of a title. */
const TITLE_LENGTH = 75;

/**
 * Adds what the page is ("Wallpaper", "PFP", "TikTok Banner") to a stored
 * title that never says so, ahead of the site name. Titles that already say it
 * are returned as they are. A long title gives up the site name first, which
 * Google shows beside the result anyway.
 */
export function withKindInTitle(
  seoTitle: string,
  contentType: "wallpaper" | "pfp" | "banner" = "wallpaper",
  deviceType: "phone" | "tablet" | "both" = "both",
  brandName: string = brand.name,
): string {
  const suffix = ` | ${brandName}`;
  const branded = seoTitle.endsWith(suffix);
  const subject = (branded ? seoTitle.slice(0, -suffix.length) : seoTitle).replace(/^title\s*:\s*/i, "").trim();
  const missing =
    contentType === "pfp"
      ? pfpDescriptor(subject)
      : contentType === "banner"
        ? bannerDescriptor(subject)
        : /\b(?:wallpapers?|backgrounds?|lock ?screens?)\b/i.test(subject)
          ? ""
          : " Wallpaper";
  if (!missing) return branded ? `${subject}${suffix}` : subject;
  const specific =
    contentType === "wallpaper" && deviceType !== "both" ? (deviceType === "tablet" ? " iPad Wallpaper" : " Phone Wallpaper") : missing;
  const base = subject.replace(/[\s.,;:–—-]+$/, "");
  const candidates = [`${base}${specific}${suffix}`, `${base}${missing}${suffix}`];
  return candidates.find((title) => title.length <= TITLE_LENGTH) ?? `${base}${missing}`;
}

export function buildWallpaperSeoFields(input: {
  title: string;
  description: string;
  primaryKeyword: string;
  brandName?: string;
  contentType?: "wallpaper" | "pfp" | "banner";
}) {
  const title = input.title.replace(/\s+/g, " ").trim();
  const description = input.description.replace(/\s+/g, " ").trim();
  const keyword = trimAtWord(input.primaryKeyword, 80)
    .replace(/\bwallpaper\s+(?:phone\s+)?wallpaper\b/gi, "phone wallpaper")
    .replace(/\bphone\s+wallpaper\s+wallpaper\b/gi, "phone wallpaper")
    .replace(/\s+/g, " ")
    .trim();
  const brandName = input.brandName || brand.name;
  const suffix = ` | ${brandName}`;

  // Keep the search title anchored to the human-visible page title (H1).
  // This also preserves apostrophes/capitalization instead of turning "It's" into "It'S".
  const descriptor =
    input.contentType === "pfp"
      ? pfpDescriptor(title || keyword)
      : input.contentType === "banner"
        ? bannerDescriptor(title || keyword)
        : wallpaperDescriptor(title, keyword);
  const subjectWithDescriptor = `${title || keyword}${descriptor}`
    .replace(/\bwallpaper\s+(?:phone\s+)?wallpaper\b/gi, "phone wallpaper")
    .replace(/\s+/g, " ")
    .trim();
  const subject = title
    ? subjectWithDescriptor.length + suffix.length <= 80
      ? subjectWithDescriptor
      : title
    : trimAtWord(subjectWithDescriptor, 80 - suffix.length);
  const seoTitle = `${subject}${suffix}`;
  const seoDescription = completeMetaDescription(
    description ||
      (input.contentType === "pfp"
        ? `Download ${keyword || title} as a free profile picture or PFP.`
        : input.contentType === "banner"
        ? `Download ${keyword || title} as a free TikTok profile banner, full size or split into three posts.`
        : `Download ${keyword || title} for phone and tablet.`),
  );
  return { seoTitle, seoDescription, primaryKeyword: keyword };
}
