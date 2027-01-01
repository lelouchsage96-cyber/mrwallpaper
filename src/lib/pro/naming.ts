import type { ProCatalog, ProItem } from "./catalog.ts";
import { MRWALLPAPER_AI_STYLE } from "../mrwallpaper-ai.ts";
import { trimAtWord } from "../wallpaper-seo.ts";

/** Names for a pack and its designs, written by OpenAI from small pictures of them. Plain rules only, no network. */

export const MAX_NAMING_PICTURES = 12;

export type PackNames = { title: string; about: string; designs: Record<string, string> };

/** The designs to show: the ones still called after their file first, then others from across the pack. */
export function toShow(items: ProItem[]): ProItem[] {
  const unnamed = items.filter((item) => needsName(item));
  const rest = items.filter((item) => !needsName(item));
  const room = Math.max(0, MAX_NAMING_PICTURES - unnamed.length);
  const step = Math.max(1, rest.length / Math.max(1, room));
  const spread = Array.from({ length: Math.min(room, rest.length) }, (_, index) => rest[Math.floor(index * step)]!);
  return [...unnamed.slice(0, MAX_NAMING_PICTURES), ...spread];
}

/** A design added from a file is called after the file until someone names it. One from the gallery has its caption. */
export const needsName = (item: ProItem): boolean => !item.named && !item.from;

export function namingPrompt(taken: string[]): string {
  return [
    "You name wallpaper packs for MrWallpaper.org, a curated wallpaper website. A pack is a small set of original designs for members.",
    "",
    ...MRWALLPAPER_AI_STYLE,
    "",
    "TASK RULES",
    "- You get small pictures of the designs in one pack, each after its number.",
    "- title: a name for the whole pack from what the designs share: subject, mood, style or message. 1-4 words, maximum 40 characters, title case. Leave out the words pack, collection, wallpaper, Pro and MrWallpaper.",
    "- about: one complete, natural sentence that tells a visitor what is in the pack, 60-120 characters, ending with a full stop. Name what is really in the pictures. Do not give a number of designs, a size or a resolution, and do not sell.",
    "- designs: for every picture, its number and its own name: 2-5 words, maximum 50 characters, title case, without the word wallpaper. Each name differs from the others.",
    "- When a design is built around a short quote or a Bible verse that is clearly legible, name it after those words or that reference.",
    "- Use plain words. Use no dashes as punctuation, no emoji and no exclamation marks.",
    taken.length > 0 ? `- These names are taken, so do not use them or a close variant: ${taken.map((name) => JSON.stringify(name)).join(", ")}.` : "",
  ]
    .filter((line, index, all) => line || all[index - 1])
    .join("\n");
}

const tidy = (value: unknown, max: number): string =>
  typeof value === "string" ? trimAtWord(value.replace(/\s*[\u2013\u2014]\s*/g, ", ").replace(/^["“\s]+|["”\s]+$/g, ""), max) : "";

/** What came back, held to the limits. Null when there is no usable name and line. */
export function readNames(answer: unknown, shown: ProItem[]): PackNames | null {
  const raw = (answer ?? {}) as { title?: unknown; about?: unknown; designs?: unknown };
  const title = tidy(raw.title, 60);
  const about = tidy(raw.about, 200);
  if (!title || !about) return null;
  const designs: PackNames["designs"] = {};
  for (const entry of Array.isArray(raw.designs) ? (raw.designs as Array<{ number?: unknown; name?: unknown }>) : []) {
    const item = shown[Number(entry?.number) - 1];
    const name = tidy(entry?.name, 80);
    // A name someone typed, or a gallery caption, is never replaced.
    if (item && name && needsName(item)) designs[item.id] = name;
  }
  return { title, about, designs };
}

/** Puts kept names into the catalogue. */
export function withNames(catalog: ProCatalog, packId: string, names: PackNames): ProCatalog {
  return {
    ...catalog,
    packs: catalog.packs.map((pack) =>
      pack.id === packId
        ? {
            ...pack,
            title: names.title,
            about: names.about,
            items: pack.items.map((item) => (Object.hasOwn(names.designs, item.id) ? { ...item, title: names.designs[item.id]!, named: true } : item)),
          }
        : pack,
    ),
  };
}
