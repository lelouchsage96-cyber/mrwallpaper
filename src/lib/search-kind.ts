import { normalizeQuery, STOP_WORDS } from "./search-terms.ts";

/** A search that names the kind of picture it wants: "tiktok banner", "anime pfp". */
export type KindQuery = {
  kind: "banner" | "pfp";
  /** What is left once the kind words are gone; empty means "all of them". */
  rest: string;
};

/** "Avatar" is left out on purpose: it is also a film and a series. */
const PFP_WORDS = /\b(?:pfps?|(?:profile|display) (?:pictures?|pics?|photos?|images?))\b/g;
const BANNER_WORDS = /\b(?:banners?|bannieres?|headers?|profile (?:backgrounds?|covers?))\b/g;
/** On its own, "tiktok" means the TikTok banners; beside a kind word it is filler. */
const TIKTOK = /\btik ?tok\b/g;
const PLATFORMS = new Set(["instagram", "insta", "discord", "whatsapp", "facebook", "twitter", "youtube", "threads", "profile"]);
const WALLPAPER_WORDS = /\b(?:wallpapers?|lock ?screens?)\b/;

/**
 * Which kind a search asks for, or null for an ordinary wallpaper search.
 * Wallpaper search only looks at wallpapers, so without this "tiktok banner"
 * found nothing although the site has a whole section of them.
 */
export function parseKindQuery(value: string | undefined | null): KindQuery | null {
  const query = normalizeQuery(value ?? "");
  if (!query || WALLPAPER_WORDS.test(query)) return null;
  const pfp = query.search(PFP_WORDS);
  const banner = query.search(BANNER_WORDS);
  const kind = pfp >= 0 && (banner < 0 || pfp < banner) ? "pfp" : banner >= 0 || query.search(TIKTOK) >= 0 ? "banner" : null;
  if (!kind) return null;
  const rest = query
    .replace(PFP_WORDS, " ")
    .replace(BANNER_WORDS, " ")
    .replace(TIKTOK, " ")
    .split(" ")
    .filter((word) => word && !STOP_WORDS.has(word) && !PLATFORMS.has(word))
    .join(" ");
  return { kind, rest };
}

/** The page that lists this kind, already searched. */
export function kindQueryHref({ kind, rest }: KindQuery): string {
  const base = kind === "pfp" ? "/pfps" : "/banners";
  return rest ? `${base}?q=${encodeURIComponent(rest)}` : base;
}
