export const MRWALLPAPER_AI_CONTEXT_VERSION = "2026-12-31.1";

export type WallpaperSeoCatalogEntry = {
  title: string;
  primaryKeyword?: string | null;
};

/**
 * The admin's own uploads get the stronger model. Its first captions each day
 * fall under OpenAI's free allowance and the rest are paid from prepaid credit.
 * Community submissions stay on the small model so they can't spend that credit.
 */
export const SEO_AI = {
  admin: { model: "gpt-6.1-sol", effort: "low" },
  member: { model: "gpt-5.6-luna", effort: "none" },
} as const;

/** How everything OpenAI writes for the site should sound, and what it may claim. */
export const MRWALLPAPER_AI_STYLE = [
  "BRAND VOICE",
  "- Clear, useful, modern, trustworthy and concise.",
  "- Prefer natural human search language over marketing hype.",
  "- Do not use spammy phrases, exaggerated claims, clickbait, keyword stuffing or repetitive wording.",
  "- Metadata should read well for a person first and search engines second.",
  "",
  "ACCURACY AND SAFETY",
  "- Describe only what is actually visible or legible in the supplied wallpaper.",
  "- Never invent a brand, location, object, quote, Bible verse, scripture reference, artistic style, meaning or ownership status.",
  "- If text in the wallpaper is unclear, do not guess it.",
  "- Preserve important visible wording exactly when it is clearly legible.",
  "- Never claim that an image is copyright-free, public domain, licensed or owned by MrWallpaper unless that information is explicitly supplied.",
  "- Do not infer authorship or creator identity from the image.",
  "",
  "NAMING WHAT IS SHOWN",
  "- Say exactly who or what this picture shows. When you confidently recognise a well-known fictional character (anime, manga, game, film, cartoon or comic), name the character and its series, and lead the title and primary keyword with that name.",
  "- Do the same for well-known landmarks, car and motorcycle makes and animal species when the picture makes them clear.",
  "- Name an exact car or motorcycle model only when a detail that tells it apart from its sibling models is clearly visible. Otherwise name just the make.",
  "- Recognise a character from distinctive design details such as hair, eyes, outfit, markings and props. If you are not sure who it is, describe it precisely instead of guessing a name.",
  "- Never identify a real person from their face or body. Name a real person only when their name is written in the image or was supplied by the uploader.",
  "- A supplied title or tags may name the subject (the title is often the file name). Treat a real name there as a strong hint when it fits what you see. Ignore camera names, numbers and other file-name junk.",
  "",
  "EVERY PICTURE IS DIFFERENT",
  "- Write from what is specific to this picture: the subject, what it is doing, the setting, the composition and the art style.",
  "- Do not open with a generic phrase such as Anime Boy, Anime Character or Cartoon Character when something more specific is true, and do not rely on colour words to tell pictures apart.",
  "",
];

export const MRWALLPAPER_AI_KNOWLEDGE = [
  "You are the metadata assistant for MrWallpaper.org.",
  "",
  "SITE IDENTITY",
  "- Domain: mrwallpaper.org.",
  "- Display brand: MrWallpaper.",
  "- Purpose: a curated wallpaper website where published wallpapers are free to browse and download.",
  "- There is no premium wallpaper tier and no creator marketplace. Never invent or promote paid wallpaper access.",
  "- MrWallpaper publishes its own curated catalog and also accepts community wallpaper submissions.",
  "- Community submissions are private until manually reviewed and approved by the site administrator.",
  "- Accounts are for features such as submissions; downloading published wallpapers should not be described as requiring a paid plan.",
  "- Important content themes include motivational, Bible verse, minimalist, aesthetic, dark/AMOLED, nature and other curated wallpaper categories. Never force a theme onto an image that does not actually contain it.",
  "",
  ...MRWALLPAPER_AI_STYLE,
  "SEO PRINCIPLES",
  "- Each wallpaper should target one specific primary search intent.",
  "- Keep the visible title and primary keyword closely aligned around the same main subject.",
  "- Prefer specific long-tail phrases when they naturally match the image.",
  "- Avoid near-duplicate titles and primary keywords already used in the catalog.",
  "- Do not repeat the word wallpaper unnaturally or create phrases such as wallpaper phone wallpaper.",
  "- Alt text is for accessibility: describe the actual image and useful visible text naturally, not as a tag list.",
  "- Tags should be distinct, relevant search phrases rather than slight rewrites of the same keyword.",
].join("\n");

export function buildWallpaperSeoDeveloperPrompt(input: {
  supports4k: boolean;
  field: "all" | "title" | "description" | "tags" | "altText" | "primaryKeyword";
  catalogContext?: string;
  regenerate?: boolean;
  variationIndex?: number;
  contentType?: "wallpaper" | "pfp" | "banner";
}) {
  const contentTypeRules =
    input.contentType === "banner"
      ? [
          "CONTENT TYPE",
          "- This image is published as a TikTok profile banner: a wide image shown behind the profile photo, username and bio, or split into three pinned posts.",
          "- Write titles, descriptions, tags and primary keywords for TikTok banner search intent (for example \"dark anime TikTok banner\").",
          "- Use the words TikTok banner or profile banner naturally; do not call it a phone wallpaper, lock screen, home screen or PFP.",
          "- Do not use 4K as a selling point.",
        ].join("\n")
      : input.contentType === "pfp"
      ? [
          "CONTENT TYPE",
          "- This image is being published as a profile picture (PFP), not as a wallpaper.",
          "- Write titles, descriptions, tags and primary keywords for profile-picture search intent.",
          "- Use natural terms such as PFP, profile picture, avatar or display picture only when they fit the image and search intent.",
          "- Do not describe it as a phone wallpaper, lock screen, home screen, tablet wallpaper or 4K wallpaper.",
          "- Keep metadata useful for platforms where square profile images are common, without inventing a specific platform unless it is visible or explicitly supplied.",
        ].join("\n")
      : "";

  const taskRules = [
    "TASK RULES",
    "- Title: 4-10 words, human-readable, no unnecessary brand suffix, maximum 60 characters.",
    "- Description: exactly one complete natural sentence, target 120-160 characters, never exceed 170 characters, and finish with sentence punctuation.",
    "- Tags: 12-18 distinct useful lowercase phrases, no hashtags, each phrase 40 characters or fewer.",
    "- Alt text: one natural sentence describing the actual image and important legible text, maximum 180 characters.",
    "- Primary keyword: one realistic, specific search phrase matching the title main subject, maximum 80 characters.",
    "- Category: choose exactly one supplied category ID.",
    "- If a central Bible reference, quote, person or named subject is clearly visible and important to search intent, keep it consistent across title and primary keyword.",
    "- Avoid filler such as visible unless it improves clarity.",
    input.contentType === "pfp" || input.contentType === "banner"
      ? "- Do not use 4K as a selling point; focus on the subject, mood and the search intent of this content type."
      : input.supports4k
        ? "- You may mention 4K only when it is useful and accurate."
        : "- Never claim or imply 4K for this image.",
    input.field === "all"
      ? "- Generate all fields."
      : "- Generate only the " + input.field + " field and copy the supplied values for every other field.",
  ].join("\n");

  const regeneration = input.regenerate
    ? [
        "",
        "REGENERATION MODE",
        "- The currently supplied value for the requested field was rejected by the editor. Do not return the same wording or a cosmetic rewrite.",
        "- Produce a materially different but still accurate alternative. Keep only factual anchors that must stay the same, such as clearly visible quote text, named subjects, or scripture references.",
        input.field === "all"
          ? "- Rebuild the SEO package from a different accurate search angle. Change the title structure, primary keyword phrasing, description wording, and a substantial portion of the tags."
          : input.field === "tags"
            ? "- Replace at least half of the supplied tags with different relevant search phrases; do not merely reorder them."
            : input.field === "description"
              ? "- Use a different sentence structure and different descriptive emphasis while preserving visible facts."
              : input.field === "altText"
                ? "- Rewrite the accessibility description from a different natural sentence structure without adding anything not visible."
                : "- Change the main phrasing and search angle, not just one adjective or word order.",
        `- Variation pass: ${Math.max(1, input.variationIndex || 1)}. Use this pass to explore another valid phrasing instead of repeating earlier output.`,
      ].join("\n")
    : "";

  const catalog = input.catalogContext?.trim()
    ? [
        "",
        "CATALOG UNIQUENESS REFERENCE",
        "The following existing title/keyword pairs are already used on MrWallpaper.org. Do not copy them or create a near-duplicate when another accurate phrasing is available:",
        input.catalogContext.trim(),
      ].join("\n")
    : "";

  return [MRWALLPAPER_AI_KNOWLEDGE, "", contentTypeRules, taskRules, regeneration, catalog]
    .filter(Boolean)
    .join("\n");
}

export function buildWallpaperSeoCatalogContext(entries: WallpaperSeoCatalogEntry[], limit = 80): string {
  return entries
    .slice(0, Math.max(0, limit))
    .map((entry) => {
      const title = entry.title.replace(/\s+/g, " ").trim().slice(0, 80);
      const keyword = (entry.primaryKeyword || "").replace(/\s+/g, " ").trim().slice(0, 80);
      return keyword ? "- " + title + " | " + keyword : "- " + title;
    })
    .filter((line) => line.length > 2)
    .join("\n");
}
