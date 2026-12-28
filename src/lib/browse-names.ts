/**
 * The "A to Z" pages (/browse and /browse/<collection>): every design's name
 * as a plain link, so a visitor who remembers a name can find it, and search
 * engines reach any design in three steps from the home page. Grids only link
 * to 24 at a time, which left older designs dozens of "Next" clicks away.
 *
 * Names only, no pictures: the pages stay light and use no image resizing.
 */

export type NamedItem = { title: string; path: string };
export type NameGroup = { letter: string; items: NamedItem[] };

/** Names of the PFP and banner lists; every other `/browse/<slug>` is a wallpaper category. */
export const BROWSE_KINDS = {
  pfps: { name: "PFPs", path: "/pfps" },
  banners: { name: "TikTok banners", path: "/banners" },
} as const;

export function browsePath(slug?: string): string {
  return slug ? `/browse/${slug}` : "/browse";
}

/** Some stored titles start with a leftover "Title:". */
function cleanTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().replace(/^title\s*:\s*/i, "");
}

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Sorted by name and split by first letter; anything else goes under "#", last. */
export function groupByLetter(items: readonly NamedItem[]): NameGroup[] {
  const groups = new Map<string, NamedItem[]>();
  const named = items
    .map((item) => ({ title: cleanTitle(item.title), path: item.path }))
    .filter((item) => item.title && item.path)
    .sort((a, b) => byName.compare(a.title, b.title) || (a.path < b.path ? -1 : 1));
  for (const item of named) {
    const first = item.title.normalize("NFKD").replace(/^[^\p{L}\p{N}]+/u, "").charAt(0).toUpperCase();
    const letter = /^[A-Z]$/.test(first) ? first : "#";
    const list = groups.get(letter);
    if (list) list.push(item);
    else groups.set(letter, [item]);
  }
  return [...groups]
    .map(([letter, list]) => ({ letter, items: list }))
    .sort((a, b) => (a.letter === "#" ? 1 : b.letter === "#" ? -1 : a.letter < b.letter ? -1 : 1));
}
