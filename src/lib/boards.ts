/** Shared rules for boards (named lists of saved wallpapers). */

export const BOARD_LIMITS = { boardsPerUser: 50, itemsPerBoard: 500, nameLength: 60 } as const;

const ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const ID_LENGTH = 12;

/** A short, unguessable id that doubles as the board's share link. */
export function newBoardId(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(ID_LENGTH);
  let id = "";
  for (const byte of bytes) id += ID_ALPHABET[byte % ID_ALPHABET.length];
  return id;
}

export function boardIdIsValid(id: string): boolean {
  return new RegExp(`^[${ID_ALPHABET}]{${ID_LENGTH}}$`).test(id);
}

/** Trim, collapse spaces and cap the length. Empty means no usable name. */
export function cleanBoardName(name: string): string {
  return name
    // eslint-disable-next-line no-control-regex -- strip control characters
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, BOARD_LIMITS.nameLength)
    .trim();
}

export function boardPath(id: string): string {
  return `/app/boards/${id}`;
}

/**
 * Boards deleted in this tab whose delete may still be on its way to the
 * server. The board list leaves them out, so a delete shows at once.
 */
export const pendingDeletedBoards = new Set<string>();

const NAME_IDEAS = ["Lock screens", "Home screens", "Dark", "Aesthetic", "Quotes", "Anime", "Nature"];

/**
 * A few one-tap names for a new board: the wallpaper's collection first, then
 * common ones, leaving out names the person already uses.
 */
export function boardNameIdeas(existing: string[], category?: string, count = 4): string[] {
  const taken = new Set(existing.map((name) => name.trim().toLowerCase()));
  const ideas: string[] = [];
  for (const raw of [category?.split("/")[0], ...NAME_IDEAS]) {
    const name = raw ? cleanBoardName(raw) : "";
    if (!name || taken.has(name.toLowerCase())) continue;
    taken.add(name.toLowerCase());
    ideas.push(name);
    if (ideas.length >= count) break;
  }
  return ideas;
}
