const STRONG = /(?<![\p{L}\p{N}])(?:(?:mother)?f[u*]c?k\p{L}*|(?:bull)?sh[i*]t\p{L}*|bitch\p{L}*|b[i*]tch|ass ?hole\p{L}*|bastards?|cunts?|dickheads?|pussy|whores?|sluts?|n[i*]gg(?:as?|ers?))(?![\p{L}\p{N}])/iu;

/** True for words that shouldn't be the first thing a visitor reads. The wallpaper still shows, only further down. */
export function strongWords(...words: string[]): boolean {
  return STRONG.test(words.join(" , ").replaceAll("_", " "));
}
