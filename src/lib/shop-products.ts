import { brand } from "./brand.ts";

/**
 * Phone cases from the Fourthwall shop, for "Complete the look" on wallpaper
 * pages. A static snapshot: matching runs on every page view and costs
 * nothing, where a live Fourthwall call would need an API token and a
 * network round trip. Update this list when a case is added or retired.
 *
 * `themes` are what the design shows (worth 3 points a hit); `colors` are
 * its main colours (1 point). A case needs at least one theme hit to match,
 * so a red wallpaper alone never pulls in an unrelated red case.
 */
export type ShopProduct = {
  slug: string;
  name: string;
  style: "Snap" | "Tough" | "MagSafe";
  price: number;
  image: string;
  themes: string[];
  colors: string[];
};

const CDN = "https://cdn.fourthwall.com/customizations/sh_ac7c23f6-d93e-4569-b1e0-7f0440be9dcf";

export const SHOP_PRODUCTS: ShopProduct[] = [
  {
    slug: "crimson-blossom-branch-snap-iphone-case",
    name: "Crimson Blossom Branch",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/66cef6f3-c18d-4649-b073-f04aefad8379.png`,
    themes: ["blossom", "flower", "floral", "spring", "branch", "romantic"],
    colors: ["red", "pink", "cream"],
  },
  {
    slug: "black-serpent-scale-snap-iphone-case",
    name: "Black Serpent Scale",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/c7527108-d91a-4252-927d-437e7c4119d8.png`,
    themes: ["serpent", "snake", "scale", "reptile", "texture"],
    colors: ["black", "charcoal", "dark"],
  },
  {
    slug: "bird-and-blossom-snap-iphone-case",
    name: "Bird and Blossom",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/3360597d-418b-4ad6-b09a-b50539db5210.png`,
    themes: ["bird", "blossom", "flower", "floral", "vintage", "botanical"],
    colors: ["cream", "beige", "olive"],
  },
  {
    slug: "crimson-scales-tough-iphone-case",
    name: "Crimson Scales",
    style: "Tough",
    price: 24.99,
    image: `${CDN}/c8343f84-3d1b-4a2d-bfb2-e85350cf4ef3.png`,
    themes: ["dragon", "scale", "abstract", "fantasy"],
    colors: ["red", "magenta", "teal", "black"],
  },
  {
    slug: "golden-dragon-magsafe-iphone-case",
    name: "Golden Dragon",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/9cd76429-4794-492f-ad71-5be0010b4c5a.png`,
    themes: ["dragon", "asian", "chinese", "oriental", "ornate"],
    colors: ["gold", "navy", "blue"],
  },
  {
    slug: "carbon-fiber-snap-iphone-case",
    name: "Carbon Fiber",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/54013cc8-a8af-47b1-a233-f249b1fc7c29.png`,
    themes: ["carbon", "car", "racing", "sport", "texture"],
    colors: ["black", "grey", "gray", "dark"],
  },
  {
    slug: "mount-fuji-rising-sun-tough-iphone-case",
    name: "Mount Fuji Rising Sun",
    style: "Tough",
    price: 24.99,
    image: `${CDN}/1ee935c3-4fd4-44b8-bdb6-92b14e33ebb0.png`,
    themes: ["fuji", "mountain", "japan", "japanese", "sunrise", "sun"],
    colors: ["red", "cream", "burgundy"],
  },
  {
    slug: "red-koi-snap-iphone-case",
    name: "Red Koi",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/d9f4ff6a-7be5-4e6e-8841-a8182ff8d2ee.png`,
    themes: ["koi", "fish", "japan", "japanese", "luck"],
    colors: ["red", "orange", "navy"],
  },
  {
    slug: "holy-chaos-magsafe-iphone-case",
    name: "Holy Chaos",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/7758ee9d-f794-4499-bce2-7cd3ba936c24.png`,
    themes: ["statue", "marble", "cross", "gothic", "renaissance", "snake", "greek"],
    colors: ["purple", "black"],
  },
  {
    slug: "neon-storm-clouds-magsafe-iphone-case",
    name: "Neon Storm Clouds",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/895ad7be-e449-4848-bb5a-88283e99ebc5.png`,
    themes: ["cloud", "storm", "neon", "y2k", "sky"],
    colors: ["pink", "black", "dark"],
  },
  {
    slug: "keep-moving-burning-soul-magsafe-iphone-case",
    name: "Keep Moving, Burning Soul",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/87694a0a-af00-419e-86ec-8f5793b42e41.png`,
    themes: ["anime", "motivation", "motivational", "fire", "flame", "retro"],
    colors: ["purple", "orange"],
  },
  {
    slug: "money-hoodie-magsafe-iphone-case",
    name: "Money Hoodie",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/7621e029-57d2-41f9-b031-f4bee6130b96.png`,
    themes: ["money", "cash", "rich", "hustle", "grind", "streetwear", "hoodie"],
    colors: ["purple", "mint", "cream"],
  },
  {
    slug: "midnight-serpents-magsafe-iphone-case",
    name: "Midnight Serpents",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/e0ed9667-9ca5-4aa7-ba9f-2d86025f74b5.png`,
    themes: ["serpent", "snake", "moon", "star", "celestial", "mystic", "witchy"],
    colors: ["violet", "purple", "gold"],
  },
  {
    slug: "halftone-cat-magsafe-iphone-case",
    name: "Halftone Cat",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/b4300650-7657-49d7-ba88-94ced923443a.png`,
    themes: ["cat", "kitten", "cozy", "cute"],
    colors: ["blue", "cream"],
  },
  {
    slug: "tokio-sounds-y2k-magsafe-iphone-case",
    name: "Tokio Sounds Y2K",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/0a8f8e71-dbce-4357-bd7d-e410897f9826.png`,
    themes: ["y2k", "tokyo", "music", "sticker", "retro", "boombox"],
    colors: ["black"],
  },
  {
    slug: "my-last-brain-cell-magsafe-iphone-case",
    name: "My Last Brain Cell",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/06fce7c6-1f33-4284-9b27-ef9c27bdf78f.png`,
    themes: ["funny", "meme", "humor", "money"],
    colors: ["green"],
  },
  {
    slug: "star-skull-magsafe-iphone-case",
    name: "Star Skull",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/b822536c-56b3-43c2-9774-785735dc370b.png`,
    themes: ["skull", "chrome", "chain", "streetwear", "crown"],
    colors: ["black", "silver"],
  },
  {
    slug: "silent-power-magsafe-iphone-case",
    name: "Silent Power",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/ce5aa284-9ddc-4aa4-85dc-6e7830b491f7.png`,
    themes: ["eye", "power", "money", "quote"],
    colors: ["black", "gold", "dark"],
  },
  {
    slug: "purple-leaf-glow-magsafe-iphone-case",
    name: "Purple Leaf Glow",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/d12ef978-dca9-4a29-b334-dbaed5a2e83f.png`,
    themes: ["leaf", "neon", "bokeh", "glow", "plant"],
    colors: ["purple", "pink", "violet"],
  },
  {
    slug: "sakura-night-cat-magsafe-iphone-case",
    name: "Sakura Night Cat",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/920a1435-60bb-40f2-a8c1-671dc8990809.png`,
    themes: ["sakura", "cherry", "blossom", "cat", "japan", "japanese", "lantern"],
    colors: ["indigo", "pink", "blue"],
  },
  {
    slug: "liquid-chrome-magsafe-iphone-case",
    name: "Liquid Chrome",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/bdc5b48d-9fe8-44fe-8ac6-c93657fa7ef7.png`,
    themes: ["chrome", "liquid", "metal", "metallic", "y2k"],
    colors: ["black", "silver"],
  },
  {
    slug: "maroon-leopard-magsafe-iphone-case",
    name: "Maroon Leopard",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/15c4117e-a8af-4837-925a-caac947e91a1.png`,
    themes: ["leopard", "cheetah", "animal print"],
    colors: ["maroon", "burgundy", "red"],
  },
  {
    slug: "blue-zebra-wave-iphone-snap-case",
    name: "Blue Zebra Wave",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/b09cd027-76ea-4598-977a-c71e14c80a50.png`,
    themes: ["zebra", "stripe", "wave", "wavy"],
    colors: ["blue", "gray", "grey"],
  },
  {
    slug: "dynamic-motion-snap-iphone-case",
    name: "Dynamic Motion",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/644adba3-3feb-47fd-83e0-a5feca30b796.png`,
    themes: ["dance", "dancer", "motion", "silhouette"],
    colors: ["black", "white"],
  },
  {
    slug: "ethereal-drip-snap-iphone-case",
    name: "Ethereal Drip",
    style: "Snap",
    price: 19.99,
    image: `${CDN}/eb3bce30-79d4-4103-bba1-1a33e701ca7b.png`,
    themes: ["drip", "face", "surreal", "ink"],
    colors: ["black", "white", "dark"],
  },
  {
    slug: "samurai-spirit-magsafe-iphone-case",
    name: "Samurai Spirit",
    style: "MagSafe",
    price: 29.99,
    image: `${CDN}/38f03bd1-11bd-4371-b3a7-63984e5307d7.png`,
    themes: ["samurai", "warrior", "katana", "japan", "japanese"],
    colors: ["red", "blue"],
  },
  {
    slug: "karma-tough-iphone-case",
    name: "Karma",
    style: "Tough",
    price: 24.99,
    image: `${CDN}/27618a81-0bae-4185-9365-a90b8fccb0b6.png`,
    themes: ["karma", "gothic", "typography"],
    colors: ["red", "black", "dark"],
  },
];

export function shopProductUrl(product: ShopProduct): string {
  return `${brand.shop.fourthwall}/products/${product.slug}`;
}

/** Lowercase words with a trailing plural "s" dropped ("cats" -> "cat"). */
function words(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2) continue;
    out.add(raw);
    if (raw.length > 3 && raw.endsWith("s") && !raw.endsWith("ss")) out.add(raw.slice(0, -1));
  }
  return out;
}

const THEME_POINTS = 3;
const COLOR_POINTS = 1;

/**
 * The cases whose design matches a wallpaper's title, tags, category and
 * keyword, best first. A case needs at least one theme hit.
 */
export function matchShopProducts(
  source: { title: string; tags: string[]; categoryName?: string; primaryKeyword?: string | null },
  limit = 2,
): ShopProduct[] {
  const bag = words([source.title, source.categoryName ?? "", source.primaryKeyword ?? "", ...source.tags].join(" "));
  const has = (term: string) => term.split(" ").every((part) => bag.has(part));
  const scored = SHOP_PRODUCTS.map((product, index) => {
    const themeHits = product.themes.filter(has).length;
    const colorHits = product.colors.filter(has).length;
    return { product, index, themeHits, score: themeHits * THEME_POINTS + colorHits * COLOR_POINTS };
  }).filter((entry) => entry.themeHits > 0);
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map((entry) => entry.product);
}
