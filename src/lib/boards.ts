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
