/**
 * "Find your wallpaper": a short guessing game (/find). The visitor thinks of a
 * look, answers a few questions, and the game names one wallpaper.
 *
 * Wallpapers carry no mood or colour fields, so each one's traits are read from
 * the text it already has: title, keyword, tags, alt text and description. That
 * happens on the server, once per catalogue copy, so a new upload joins the game
 * by itself. Main colours come from the pictures instead, through a table made
 * ahead of time (`server/quiz-colours.json`); a wallpaper that is not in it goes
 * by its text. The browser gets a small table of traits and does the guessing.
 *
 * Pure: no server or app imports. `src/lib/wallpaper-quiz.test.ts` covers it.
 */

/**
 * Trait -> words that show it. `_` joins a phrase of two or three words. A word
 * also matches its simple plural, so "cat" covers "cats". The order is the
 * order in the packed table, which is built and read by the same deploy.
 */
const TRAIT_WORDS = {
  // Mood
  dark: "dark moody gothic shadowy shadow eerie grunge horror amoled oled mysterious pitch-black spooky haunting stormy black_background black_wallpaper",
  soft: "soft dreamy calm calming pastel serene peaceful gentle cozy delicate romantic tranquil quiet relaxing soothing ethereal softly",
  cute: "cute playful funny whimsical adorable cheerful kawaii girly humorous charming goofy silly smiling cartoon plush",
  bold: "bold dramatic vivid edgy fierce intense action dynamic vibrant powerful striking energetic explosive fiery electric",
  // Main colour
  black: "black amoled oled pitch-black jet-black black-and-white monochrome",
  white: "white off-white ivory black-and-white monochrome",
  red: "red crimson scarlet burgundy maroon",
  pink: "pink rose-pink blush magenta fuchsia",
  blue: "blue navy teal turquoise cyan azure cobalt",
  purple: "purple violet lavender lilac indigo",
  green: "green emerald olive sage lime mint",
  yellow: "yellow gold golden",
  orange: "orange amber peach sunset coral",
  brown: "brown beige cream tan sepia coffee neutral taupe",
  grey: "gray grey silver chrome grayscale metallic",
  mono: "black-and-white black_and_white monochrome grayscale greyscale",
  // What it is about
  words: "quote typography lettering affirmation verse scripture handwritten reading mantra words phrase text_wallpaper message",
  motivation: "motivational motivation mindset discipline success hustle ambition productivity self_improvement personal_growth inspirational goal_setting",
  faith: "christian bible faith jesus christ god scripture religious cross rosary prayer psalm islamic allah quran church biblical",
  football: "football soccer footballer barcelona madrid ronaldo messi neymar yamal mbappe ronaldinho pedri manchester_united fifa",
  sport: "football soccer basketball nba athlete sports sport boxing racing tennis cricket gym formula_1 f1",
  hero: "superhero spider-man spiderman spider_man marvel batman superman avengers iron_man deadpool venom joker doctor_doom wolverine dc_comics comic_book",
  anime: "anime manga luffy naruto goku zoro one_piece jujutsu gojo sukuna demon_slayer itachi dragon_ball anime-style shonen berserk",
  cartoon: "cartoon snoopy peanuts spongebob patrick animated_character mickey disney garfield simpsons pixar minion hello_kitty shrek stitch tom_and_jerry pokemon",
  warrior: "warrior sword knight samurai armor armored katana battle ninja swordsman",
  car: "car porsche supercar automotive ferrari bmw lamborghini mercedes vehicle truck jdm motorcycle nissan mclaren",
  animal: "animal cat dog bear leopard lion tiger wolf monkey horse bird puppy kitten panther butterfly rabbit bunny eagle snake shark whale dolphin panda fox fish deer dove swan frog penguin duck gorilla snoopy hello_kitty garfield",
  cat: "cat kitten kitty",
  dog: "dog puppy bulldog",
  wildcat: "leopard lion tiger panther cheetah jaguar wolf",
  person: "player man woman girl boy portrait rapper singer actor athlete model musician celebrity footballer person ronaldo messi neymar yamal ronaldinho mbappe pedri",
  music: "music rapper singer album hip-hop hip_hop musician travis_scott drake kanye concert guitar band headphones vinyl",
  fashion: "fashion streetwear nike supreme bape gucci louis_vuitton chanel stussy brand dior jordan adidas prada chrome_hearts monogram sneaker designer swoosh",
  money: "money cash dollar wealth rich luxury millionaire financial watch rolex",
  sky: "sky cloud cloudy sunset sunrise cloudscape horizon",
  space: "space galaxy planet moon astronaut cosmic celestial starry nebula universe earth constellation star-filled",
  water: "ocean sea water beach wave underwater lake coastal river rain rainy tropical island waterfall",
  land: "mountain forest tree field landscape nature valley leaf meadow scenery desert botanical grass hill jungle",
  flower: "flower floral rose lily tulip daisy blossom petal sunflower bouquet orchid sakura cherry_blossom",
  city: "city skyline street building cityscape urban tower architecture bridge skyscraper new_york paris tokyo los_angeles",
  gothic: "gothic skull skeleton cross vampire castle demon devil reaper ghost bat grave horror halloween winged angel",
  statue: "statue sculpture classical renaissance marble greek painting baroque museum oil_painting van_gogh",
  sweet: "bow ribbon heart coquette girly feminine lace teddy plush love kiss couple",
  pattern: "pattern repeating plaid striped geometric gradient swirl abstract texture textured checkered monogram grid collage",
  festive: "christmas holiday santa festive snowman halloween pumpkin new_year valentine reindeer",
  winter: "snow snowy winter ice icy frozen snowflake",
  game: "gaming game video_game playstation xbox minecraft gta controller fortnite nintendo mario",
  retro: "vintage retro nostalgic old-school classic poster newspaper y2k 90s polaroid film",
  plain: "minimal minimalist simple clean plain solid minimalistic",
  neon: "neon glowing glow luminous lightning laser glows radiant",
  // Favourites with enough wallpapers to be worth a direct guess
  spiderman: "spider-man spiderman spider_man peter_parker miles_morales",
  batman: "batman gotham dark_knight",
  snoopy: "snoopy peanuts",
  ronaldo: "ronaldo cr7",
  messi: "messi",
  neymar: "neymar",
  porsche: "porsche",
  onepiece: "one_piece luffy zoro",
  jujutsu: "jujutsu gojo sukuna",
  doom: "doctor_doom dr_doom",
  nike: "nike swoosh jordan",
} as const;

export type Trait = keyof typeof TRAIT_WORDS;
export const TRAITS = Object.keys(TRAIT_WORDS) as Trait[];

/** 0 not mentioned, 1 mentioned in passing, 2 clearly there. */
export type Strength = 0 | 1 | 2;

export type QuizSource = {
  title: string;
  keyword?: string | null;
  tags: string[];
  alt?: string | null;
  description?: string | null;
  category?: string | null;
};

/** A category an admin picked says more than any word in the text. */
const CATEGORY_TRAITS: Record<string, Trait[]> = {
  "bible-verse": ["faith"],
  islamic: ["faith"],
  cars: ["car"],
  anime: ["anime"],
  animals: ["animal"],
  space: ["space"],
  nature: ["land"],
  city: ["city"],
  minimal: ["plain"],
  vintage: ["retro"],
  dark: ["dark"],
  amoled: ["dark", "black"],
  love: ["sweet"],
};

const LEXICON = (() => {
  const words = new Map<string, number[]>();
  TRAITS.forEach((trait, index) => {
    for (const word of TRAIT_WORDS[trait].split(" ")) {
      const key = word.replaceAll("_", " ");
      words.set(key, [...(words.get(key) ?? []), index]);
    }
  });
  return words;
})();

function tokens(text: string): string[] {
  return (text.toLowerCase().replace(/[’']s\b/g, "").match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? []) as string[];
}

function lookup(word: string): number[] | undefined {
  return LEXICON.get(word) ?? (word.length > 3 && word.endsWith("s") ? LEXICON.get(word.slice(0, -1)) : undefined);
}

/** Traits named in one piece of text. */
function traitsIn(text: string): Set<number> {
  const found = new Set<number>();
  const list = tokens(text);
  for (let i = 0; i < list.length; i += 1) {
    for (let n = 1; n <= 3 && i + n <= list.length; n += 1) {
      for (const index of lookup(n === 1 ? list[i] : list.slice(i, i + n).join(" ")) ?? []) found.add(index);
    }
  }
  return found;
}

export function readTraits(item: QuizSource): Strength[] {
  const score = new Array<number>(TRAITS.length).fill(0);
  const add = (text: string | null | undefined, points: number) => {
    if (text) for (const index of traitsIn(text)) score[index] += points;
  };
  add(item.title, 3);
  add(item.keyword, 3);
  add(item.alt, 2);
  add(item.description, 1);
  for (const tag of item.tags) add(tag, 1);
  for (const trait of CATEGORY_TRAITS[item.category ?? ""] ?? []) score[TRAITS.indexOf(trait)] += 4;
  const strengths = score.map((points): Strength => (points >= 3 ? 2 : points >= 1 ? 1 : 0));
  // "Man", "girl" or "portrait" next to a drawn character is not a real person.
  const of = (trait: Trait) => strengths[TRAITS.indexOf(trait)];
  const drawn = (["hero", "anime", "cartoon", "game"] as const).some((trait) => of(trait) === 2);
  if (drawn && !of("sport") && !of("music")) strengths[TRAITS.indexOf("person")] = Math.min(1, of("person")) as Strength;
  return strengths;
}

// -- questions --------------------------------------------------------------

/** An option stands for any one of its traits. */
export type QuizOption = { id: string; label: string; traits: Trait[]; hex?: string };
export type QuizQuestion =
  /** `none`: "None of these" is an answer of its own, not a "Not sure". */
  | { id: string; kind: "pick"; text: string; options: QuizOption[]; none?: true }
  | { id: string; kind: "yesno"; text: string; trait: Trait };

const yesNo = (trait: Trait, text: string): QuizQuestion => ({ id: trait, kind: "yesno", text, trait });

export const QUESTIONS: QuizQuestion[] = [
  {
    id: "mood", kind: "pick", text: "What’s the mood?",
    options: [
      { id: "dark", label: "Dark and moody", traits: ["dark"] },
      { id: "soft", label: "Soft and dreamy", traits: ["soft"] },
      { id: "cute", label: "Cute and fun", traits: ["cute"] },
      { id: "bold", label: "Bold and loud", traits: ["bold"] },
    ],
  },
  {
    id: "colour", kind: "pick", text: "Which colour do you see most?",
    options: [
      { id: "black", label: "Black", traits: ["black"], hex: "#0b0b0f" },
      { id: "white", label: "White", traits: ["white"], hex: "#f5f5f7" },
      { id: "red", label: "Red", traits: ["red"], hex: "#e0313a" },
      { id: "pink", label: "Pink", traits: ["pink"], hex: "#f472b6" },
      { id: "orange", label: "Orange", traits: ["orange"], hex: "#f97316" },
      { id: "yellow", label: "Gold", traits: ["yellow"], hex: "#e5b52b" },
      { id: "green", label: "Green", traits: ["green"], hex: "#22a55a" },
      { id: "blue", label: "Blue", traits: ["blue"], hex: "#2f6bff" },
      { id: "purple", label: "Purple", traits: ["purple"], hex: "#8b5cf6" },
      { id: "brown", label: "Beige", traits: ["brown"], hex: "#c7a886" },
      { id: "grey", label: "Silver", traits: ["grey"], hex: "#b8bcc6" },
    ],
  },
  {
    id: "about", kind: "pick", text: "What’s on it?", none: true,
    options: [
      { id: "character", label: "A character", traits: ["anime", "hero", "cartoon", "game"] },
      { id: "words", label: "Words or a quote", traits: ["words"] },
      { id: "person", label: "A real person", traits: ["person"] },
      { id: "nature", label: "Nature or space", traits: ["sky", "space", "water", "land", "flower"] },
      { id: "car", label: "A car", traits: ["car"] },
      { id: "animal", label: "An animal", traits: ["animal"] },
      { id: "style", label: "Street or gothic style", traits: ["fashion", "gothic", "money"] },
      { id: "art", label: "Art or patterns", traits: ["pattern", "statue", "retro"] },
    ],
  },
  {
    id: "character", kind: "pick", text: "What kind of character?", none: true,
    options: [
      { id: "anime", label: "Anime", traits: ["anime"] },
      { id: "hero", label: "Superhero or villain", traits: ["hero"] },
      { id: "cartoon", label: "Cartoon", traits: ["cartoon"] },
      { id: "game", label: "Video game", traits: ["game"] },
    ],
  },
  {
    id: "place", kind: "pick", text: "What can you see in it?", none: true,
    options: [
      { id: "sky", label: "The sky", traits: ["sky"] },
      { id: "space", label: "Moon and stars", traits: ["space"] },
      { id: "water", label: "The sea or rain", traits: ["water"] },
      { id: "land", label: "Mountains or trees", traits: ["land"] },
      { id: "flower", label: "Flowers", traits: ["flower"] },
      { id: "city", label: "A city", traits: ["city"] },
    ],
  },
  yesNo("mono", "Is it black and white?"),
  yesNo("words", "Are there words on it?"),
  yesNo("person", "Is there a real person on it?"),
  yesNo("motivation", "Should it push you to keep going?"),
  yesNo("faith", "Is it about faith?"),
  yesNo("sport", "Is it about sport?"),
  yesNo("football", "Is it a football wallpaper?"),
  yesNo("hero", "Is there a superhero or villain?"),
  yesNo("anime", "Is it from an anime?"),
  yesNo("cartoon", "Is it a cartoon character?"),
  yesNo("warrior", "Is there a sword or armour?"),
  yesNo("car", "Is there a car?"),
  yesNo("animal", "Is there an animal?"),
  yesNo("cat", "Is it a cat?"),
  yesNo("dog", "Is it a dog?"),
  yesNo("wildcat", "Is it a wild animal, like a lion or a wolf?"),
  yesNo("music", "Is it about music?"),
  yesNo("fashion", "Is it a streetwear or fashion look?"),
  yesNo("money", "Is it about money or luxury?"),
  yesNo("sky", "Can you see the sky?"),
  yesNo("space", "Is it up in space, or under the moon and stars?"),
  yesNo("water", "Is there water, like the sea or rain?"),
  yesNo("land", "Are there trees or mountains?"),
  yesNo("flower", "Are there flowers?"),
  yesNo("city", "Is it in a city?"),
  yesNo("gothic", "Is it gothic, with skulls, crosses or wings?"),
  yesNo("statue", "Does it look like a painting or a statue?"),
  yesNo("sweet", "Are there bows, hearts or love?"),
  yesNo("pattern", "Is it a pattern or abstract shapes?"),
  yesNo("festive", "Is it for a holiday, like Christmas?"),
  yesNo("winter", "Is there snow or ice?"),
  yesNo("game", "Is it from a video game?"),
  yesNo("retro", "Does it look old school?"),
  yesNo("plain", "Do you want it clean and simple?"),
  yesNo("neon", "Is something glowing, like neon or lightning?"),
  yesNo("spiderman", "Is it Spider-Man?"),
  yesNo("batman", "Is it Batman?"),
  yesNo("snoopy", "Is it Snoopy?"),
  yesNo("ronaldo", "Is it Ronaldo?"),
  yesNo("messi", "Is it Messi?"),
  yesNo("neymar", "Is it Neymar?"),
  yesNo("porsche", "Is it a Porsche?"),
  yesNo("onepiece", "Is it from One Piece?"),
  yesNo("jujutsu", "Is it from Jujutsu Kaisen?"),
  yesNo("doom", "Is it Doctor Doom?"),
  yesNo("nike", "Is there a Nike logo?"),
];

/** Trait -> the narrower traits inside it. No animal means no cat; a cat means an animal. */
const NARROWER: Partial<Record<Trait, Trait[]>> = {
  animal: ["cat", "dog", "wildcat", "snoopy"],
  cartoon: ["snoopy"],
  sport: ["football"],
  football: ["ronaldo", "messi", "neymar"],
  person: ["ronaldo", "messi", "neymar"],
  hero: ["spiderman", "batman", "doom"],
  anime: ["onepiece", "jujutsu"],
  car: ["porsche"],
  fashion: ["nike"],
  // Moon and stars are in the sky.
  sky: ["space"],
};

/** Only one of each group can be true, so a yes to one answers the others. */
const ONE_OF: Trait[][] = [
  ["person", "anime", "hero", "cartoon", "game"],
  ["cat", "dog", "wildcat"],
  ["ronaldo", "messi", "neymar"],
  ["spiderman", "batman", "doom"],
  ["onepiece", "jujutsu"],
  ["mono", "red", "pink", "blue", "purple", "green", "yellow", "orange", "brown"],
];

/** Not worth asking about once it is a car. */
const CAR_IS_NOT: Trait[] = ["anime", "hero", "cartoon", "game", "animal", "pattern", "statue", "flower", "gothic", "warrior"];

// -- packing ----------------------------------------------------------------

/** What the browser downloads: ids, a popularity step (0 to 9) and traits. */
export type PackedQuiz = { ids: string[]; pop: string; traits: string };

/** Three traits (0 to 2 each) per character. */
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZa";
const ROW = Math.ceil(TRAITS.length / 3);

/** The colour traits, first to last, as `quiz-colours.json` stores them. */
const COLOURS = TRAITS.slice(TRAITS.indexOf("black"), TRAITS.indexOf("mono") + 1);

/** Puts the colours seen in the picture over the ones read from the text. */
function useSeenColours(row: Strength[], code: string, item: QuizSource): void {
  // "Red Porsche" is what people call it, even when most of the picture is dark.
  // A colour only mentioned elsewhere ("red taillights") does not count.
  const title = traitsIn(item.title);
  const keyword = traitsIn(item.keyword ?? "");
  COLOURS.forEach((trait, i) => {
    const index = TRAITS.indexOf(trait);
    const seen = Math.floor(DIGITS.indexOf(code[Math.floor(i / 3)]) / [9, 3, 1][i % 3]) % 3;
    const named = trait === "mono" ? 0 : Number(title.has(index)) + Number(keyword.has(index));
    row[index] = Math.min(2, seen + named) as Strength;
  });
}

/** `colours`: wallpaper id -> its colours as seen in the picture, packed like the traits. */
export function packQuiz(
  items: Array<QuizSource & { id: string; downloads: number }>,
  colours: Record<string, string> = {},
): PackedQuiz {
  let traits = "";
  let pop = "";
  for (const item of items) {
    const row = readTraits(item);
    if (colours[item.id]) useSeenColours(row, colours[item.id], item);
    for (let i = 0; i < TRAITS.length; i += 3) traits += DIGITS[row[i] * 9 + (row[i + 1] ?? 0) * 3 + (row[i + 2] ?? 0)];
    pop += Math.min(9, Math.floor(Math.log2(1 + Math.max(0, item.downloads))));
  }
  return { ids: items.map((item) => item.id), pop, traits };
}

// -- the game ---------------------------------------------------------------

/** "unsure", "yes", "no", "none" (of these), or a picked option's id. */
export type QuizAnswer = string;

/** How likely a "yes" is, by how clearly the text shows the trait. Text misses
 * things and people answer loosely, so nothing is ever ruled out for good. */
const YES: Record<Strength, number> = { 0: 0.06, 1: 0.45, 2: 0.93 };
const PICK: Record<Strength, number> = { 0: 0.05, 1: 0.5, 2: 1 };
/** "None of these", by the clearest trait among the options. */
const NONE: Record<Strength, number> = { 0: 0.5, 1: 0.25, 2: 0.1 };

export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 12;
/** Sure enough to guess early. */
const CONFIDENT = 0.45;

/** The answers that say something, in the order of the table's columns. */
function answersTo(question: QuizQuestion): QuizAnswer[] {
  if (question.kind === "yesno") return ["yes", "no"];
  const ids = question.options.map((option) => option.id);
  return question.none ? [...ids, "none"] : ids;
}

export class QuizGame {
  readonly asked: Array<{ question: QuizQuestion; answer: QuizAnswer }> = [];
  private readonly size: number;
  private readonly rows: Uint8Array;
  private readonly prior: Float64Array;
  private weights: Float64Array;
  private readonly tables = new Map<string, { answers: number; chances: Float32Array; known: Float32Array }>();
  private readonly random: () => number;
  readonly ids: string[];

  constructor(packed: PackedQuiz, random: () => number = Math.random) {
    this.ids = packed.ids;
    this.random = random;
    this.size = packed.ids.length;
    this.rows = new Uint8Array(this.size * TRAITS.length);
    for (let item = 0; item < this.size; item += 1) {
      for (let c = 0; c < ROW; c += 1) {
        const value = DIGITS.indexOf(packed.traits[item * ROW + c]);
        const three = [Math.floor(value / 9), Math.floor(value / 3) % 3, value % 3];
        three.forEach((strength, k) => {
          if (c * 3 + k < TRAITS.length) this.rows[item * TRAITS.length + c * 3 + k] = strength;
        });
      }
    }
    // Popular wallpapers start slightly ahead, with a little chance mixed in so
    // the same answers do not always end on the same picture.
    this.prior = Float64Array.from(packed.pop, (step) => (1 + Number(step) * 0.06) * (0.85 + random() * 0.3));
    this.weights = this.normal(this.prior);
  }

  private normal(weights: Float64Array): Float64Array {
    let sum = 0;
    for (const w of weights) sum += w;
    return weights.map((w) => w / (sum || 1));
  }

  private strength(item: number, trait: Trait): Strength {
    return this.rows[item * TRAITS.length + TRAIT_INDEX[trait]] as Strength;
  }

  /**
   * For every wallpaper, the chance of each answer to this question if it were
   * the one in mind, and that row's certainty (sum of p log p). Worked out once
   * per question, so choosing the next question stays instant on a phone.
   */
  private table(question: QuizQuestion): { answers: number; chances: Float32Array; known: Float32Array } {
    const key = question.kind === "yesno" ? question.id : [question.id, ...question.options.map((o) => o.id)].join();
    let table = this.tables.get(key);
    if (table) return table;
    const answers = answersTo(question).length;
    const chances = new Float32Array(this.size * answers);
    const known = new Float32Array(this.size);
    for (let item = 0; item < this.size; item += 1) {
      let row: number[];
      if (question.kind === "yesno") {
        const yes = YES[this.strength(item, question.trait)];
        row = [yes, 1 - yes];
      } else {
        const clear = question.options.map(
          (option) => Math.max(...option.traits.map((trait) => this.strength(item, trait))) as Strength,
        );
        const raw = clear.map((strength) => PICK[strength]);
        if (question.none) raw.push(NONE[Math.max(...clear) as Strength]);
        const sum = raw.reduce((a, b) => a + b, 0);
        row = raw.map((value) => value / sum);
      }
      row.forEach((chance, a) => {
        chances[item * answers + a] = chance;
        known[item] += chance * Math.log2(chance);
      });
    }
    table = { answers, chances, known };
    this.tables.set(key, table);
    return table;
  }

  /** How much an answer to this question is expected to tell, in bits. */
  private gain(question: QuizQuestion): number {
    const { answers, chances, known } = this.table(question);
    const totals = new Array<number>(answers).fill(0);
    let bits = 0;
    for (let item = 0; item < this.size; item += 1) {
      const w = this.weights[item];
      if (w < 1e-7) continue;
      bits += w * known[item];
      for (let a = 0; a < answers; a += 1) totals[a] += w * chances[item * answers + a];
    }
    return bits - totals.reduce((sum, p) => sum + (p > 0 ? p * Math.log2(p) : 0), 0);
  }

  /**
   * What the answers so far already say, trait by trait: true, false, or not in
   * the map. Asking about any of these again would sound like not listening.
   */
  private known(): Map<Trait, boolean> {
    const known = new Map<Trait, boolean>();
    const no = (trait: Trait) => {
      if (known.has(trait)) return;
      known.set(trait, false);
      NARROWER[trait]?.forEach(no);
    };
    const yes = (trait: Trait) => {
      known.set(trait, true);
      for (const wider of TRAITS) if (NARROWER[wider]?.includes(trait) && !known.get(wider)) yes(wider);
      for (const group of ONE_OF) if (group.includes(trait)) group.forEach(no);
    };
    for (const { question, answer } of this.asked) {
      if (question.kind === "yesno") {
        if (answer === "yes") yes(question.trait);
        else if (answer === "no") no(question.trait);
        continue;
      }
      if (answer === "none") question.options.forEach((option) => option.traits.forEach(no));
      const picked = question.options.find((option) => option.id === answer);
      if (picked?.traits.length === 1) yes(picked.traits[0]);
      if (picked?.id === "character") no("person");
      // "Is it from an anime?" about a car sounds odd.
      if (picked?.id === "car") CAR_IS_NOT.forEach(no);
    }
    return known;
  }

  /** The question as it can still be asked, without what is already answered, or null. */
  private open(question: QuizQuestion, known: Map<Trait, boolean>): QuizQuestion | null {
    if (question.kind === "yesno") return known.has(question.trait) ? null : question;
    if (question.id === "character" && !this.asked.some((entry) => entry.answer === "character")) return null;
    // One answer fits here, and it has been given.
    if (question.id !== "place" && question.options.some((o) => o.traits.some((trait) => known.get(trait)))) return null;
    const options = question.options.filter((option) => !option.traits.every((trait) => known.has(trait)));
    if (options.length === question.options.length) return question;
    return options.length < 3 ? null : { ...question, options };
  }

  /** The next question, or null when it is time to guess. */
  next(): QuizQuestion | null {
    if (this.asked.length === 0) return QUESTIONS[0];
    if (this.asked.length >= MAX_QUESTIONS) return null;
    if (this.asked.length >= MIN_QUESTIONS && Math.max(...this.weights) >= CONFIDENT) return null;
    const used = new Set(this.asked.map((entry) => entry.question.id));
    const known = this.known();
    const ranked = QUESTIONS.filter((question) => !used.has(question.id))
      .map((question) => this.open(question, known))
      .filter((question) => question !== null)
      .map((question) => ({ question, gain: this.gain(question) }))
      .sort((a, b) => b.gain - a.gain);
    const best = ranked[0];
    if (!best || (this.asked.length >= MIN_QUESTIONS && best.gain < 0.08)) return null;
    // Any question nearly as good as the best will do, so games differ.
    const close = ranked.filter((entry) => entry.gain >= best.gain * 0.85).slice(0, 3);
    return close[Math.floor(this.random() * close.length)].question;
  }

  answer(question: QuizQuestion, answer: QuizAnswer): void {
    this.asked.push({ question, answer });
    this.replay();
  }

  /** Takes the last answer back and returns its question. */
  undo(): QuizQuestion | null {
    const last = this.asked.pop();
    this.replay();
    return last?.question ?? null;
  }

  private replay(): void {
    const weights = Float64Array.from(this.prior);
    for (const { question, answer } of this.asked) {
      const index = answersTo(question).indexOf(answer);
      if (index < 0) continue; // not sure
      const { answers, chances } = this.table(question);
      for (let item = 0; item < this.size; item += 1) weights[item] *= chances[item * answers + index];
    }
    this.weights = this.normal(weights);
  }

  /** The likeliest wallpapers, best first. */
  best(count: number): Array<{ id: string; chance: number }> {
    return Array.from(this.weights, (chance, item) => ({ item, chance }))
      .sort((a, b) => b.chance - a.chance)
      .slice(0, count)
      .map(({ item, chance }) => ({ id: this.ids[item], chance }));
  }
}

const TRAIT_INDEX = Object.fromEntries(TRAITS.map((trait, index) => [trait, index])) as Record<Trait, number>;
