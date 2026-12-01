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
