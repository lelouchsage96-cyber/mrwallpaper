/**
 * Query parsing for wallpaper search: stop words, synonym aliases and the
 * token groups `search-v2.ts` turns into SQL. Pure and dependency-free so it
 * can be unit-tested without a database.
 */

export const STOP_WORDS = new Set([
  "wallpaper",
  "wallpapers",
  "background",
  "backgrounds",
  "download",
  "free",
  "4k",
  "hd",
  "uhd",
  "a",
  "an",
  "the",
  "for",
  "of",
  "to",
  "my",
  "your",
  "with",
  "and",
]);

export const SEARCH_ALIASES: Record<string, string[]> = {
  motivation: ["motivational", "inspiration", "inspirational"],
  motivational: ["motivation", "inspiration", "inspirational"],
  inspiration: ["inspirational", "motivation", "motivational"],
  inspirational: ["inspiration", "motivation", "motivational"],
  bible: ["biblical", "scripture", "christian", "verse"],
  biblical: ["bible", "scripture", "christian", "verse"],
  scripture: ["bible", "biblical", "christian", "verse"],
  christian: ["bible", "biblical", "scripture", "verse"],
  amoled: ["oled"],
  oled: ["amoled"],
  car: ["cars", "automotive", "vehicle", "supercar", "jdm"],
  cars: ["car", "automotive", "vehicle", "supercar", "jdm"],
  jdm: ["car", "cars", "supercar"],
  supercar: ["car", "cars", "jdm", "sports car"],
  // Couples and love: the Love category plus couple designs spread across
  // Aesthetic, Anime and Animals.
  couple: ["couples", "romantic", "lovers", "valentine"],
  couples: ["couple", "romantic", "lovers", "valentine"],
  love: ["romantic", "couple", "valentine", "heart"],
  romantic: ["love", "couple", "valentine"],
  valentine: ["love", "romantic", "heart", "couple"],
  quote: ["motivational", "affirmation", "saying"],
  quotes: ["quote", "motivational", "affirmation", "saying"],
  affirmation: ["quote", "motivational"],
  moon: ["lunar", "crescent"],
  planet: ["planets", "space", "galaxy"],
  universe: ["space", "galaxy", "cosmic"],
  astronaut: ["space", "cosmic"],
  ocean: ["sea", "beach", "waves"],
  sea: ["ocean", "beach", "waves"],
  beach: ["ocean", "sea"],
  sunset: ["sunrise", "golden hour"],
  automotive: ["car", "cars", "vehicle"],
  vehicle: ["car", "cars", "automotive"],
  city: ["urban"],
  urban: ["city"],
  nature: ["landscape", "scenery"],
  landscape: ["nature", "scenery"],
  scenery: ["nature", "landscape"],
  anime: ["manga"],
  manga: ["anime"],
  islam: ["islamic", "muslim", "quran"],
  islamic: ["islam", "muslim", "quran"],
  muslim: ["islam", "islamic", "quran"],
  quran: ["islam", "islamic", "muslim"],
  football: ["soccer"],
  soccer: ["football"],
  iphone: ["phone", "mobile"],
  android: ["phone", "mobile"],
  mobile: ["phone", "iphone", "android"],
  phone: ["mobile", "iphone", "android"],
  ipad: ["tablet"],
  tablet: ["ipad"],
  minimal: ["minimalist", "clean", "simple"],
  minimalist: ["minimal", "clean", "simple"],
  cute: ["kawaii", "adorable", "sweet"],
  kawaii: ["cute", "adorable"],
  bow: ["ribbon", "bows"],
  ribbon: ["bow", "bows"],
  flower: ["flowers", "floral", "blossom"],
  flowers: ["flower", "floral", "blossom"],
  floral: ["flower", "flowers", "blossom"],
  faith: ["christian", "bible", "scripture", "jesus"],
  jesus: ["christian", "faith", "bible"],
  discipline: ["motivation", "motivational", "focus"],
  study: ["focus", "productivity", "motivation"],
  calm: ["peaceful", "soft", "serene"],
  peaceful: ["calm", "serene", "soft"],
  space: ["cosmic", "galaxy", "stars"],
  galaxy: ["space", "cosmic", "stars"],
  gray: ["grey"],
  grey: ["gray"],
  burgundy: ["maroon", "wine", "red"],
  // No desktop wallpapers exist; landscape tablet plates are the closest match.
  laptop: ["tablet", "ipad"],
  desktop: ["tablet", "ipad"],
  computer: ["tablet", "ipad"],
  pc: ["tablet", "ipad"],
  macbook: ["tablet", "ipad"],
  boy: ["boys", "couple"],
  girl: ["girls", "couple"],
  heartbreak: ["broken heart", "sad"],
  sad: ["heartbreak", "broken heart"],
  fall: ["autumn"],
  autumn: ["fall"],
};

export function normalizeQuery(value: string): string {
  return value
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9%+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchGroups(value: string): { phrase: string; groups: string[][] } {
  const normalized = normalizeQuery(value);
  if (!normalized) return { phrase: "", groups: [] };

  const rawTokens = normalized.split(" ").filter(Boolean);
  const usefulTokens = rawTokens.filter((token) => !STOP_WORDS.has(token));
  const tokens = (usefulTokens.length > 0 ? usefulTokens : rawTokens).slice(0, 6);
  const phrase = tokens.join(" ");

  const groups = tokens.map((token) => {
    const values = new Set<string>([token, ...(SEARCH_ALIASES[token] ?? [])]);
    if (token.length > 3) {
      if (token.endsWith("s")) values.add(token.slice(0, -1));
      else values.add(`${token}s`);
    }
    return [...values];
  });

  return { phrase, groups };
}

/** Word frequencies drawn from tag names, titles and category names. */
export type Vocabulary = Map<string, number>;

export function buildVocabulary(rows: Array<{ text: string; n: number }>): Vocabulary {
  const vocab: Vocabulary = new Map();
  for (const row of rows) {
    for (const word of normalizeQuery(row.text).split(" ")) {
      if (word.length < 3 || /^\d+$/.test(word) || STOP_WORDS.has(word)) continue;
      vocab.set(word, (vocab.get(word) ?? 0) + Math.max(1, Number(row.n) || 1));
    }
  }
  return vocab;
}

/** Damerau-Levenshtein (optimal string alignment), stopping early past `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i += 1) rows.push([i]);
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, rows[i - 2][j - 2] + 1);
      rows[i][j] = v;
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
  }
  return rows[a.length][b.length];
}

/**
 * "Did you mean" for a query that found nothing: swap each unknown word for the
 * most common catalogue word within one edit (two for words of 7+ letters).
 * Returns null when nothing changes, so callers never re-run the same search.
 */
export function suggestCorrection(query: string, vocab: Vocabulary): string | null {
  const words = normalizeQuery(query).split(" ").filter(Boolean);
  if (!words.length || vocab.size === 0) return null;
  let changed = false;
  const fixed = words.map((word) => {
    if (word.length < 4 || STOP_WORDS.has(word) || vocab.has(word) || SEARCH_ALIASES[word]) return word;
    const max = word.length >= 7 ? 2 : 1;
    let best: { word: string; distance: number; n: number } | null = null;
    for (const [candidate, n] of vocab) {
      if (Math.abs(candidate.length - word.length) > max) continue;
      const distance = editDistance(word, candidate, max);
      if (distance > max) continue;
      if (!best || distance < best.distance || (distance === best.distance && n > best.n)) {
        best = { word: candidate, distance, n };
      }
    }
    if (!best) return word;
    changed = true;
    return best.word;
  });
  return changed ? fixed.join(" ") : null;
}
