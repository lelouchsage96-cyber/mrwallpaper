import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PUBLIC_EDGE_CACHE } from "@/lib/cache-headers";
import type { GuestCatalog } from "@/lib/guest-catalog";
import type { WallpaperCard } from "@/lib/types";
import { packQuiz, type PackedQuiz } from "@/lib/wallpaper-quiz";
import { sharedCatalog } from "./guest-catalog-store";
import { publicServerFnCache } from "./public-cache";
import { mapCard } from "./queries";
import colours from "./quiz-colours.json";

/**
 * The guessing game (/find). Both reads come from the saved catalogue only, for
 * signed-in visitors too, so playing never wakes the database.
 */

/** Traits are read once per catalogue copy. */
const packed = new WeakMap<GuestCatalog, PackedQuiz>();

export const getQuiz = createServerFn({ method: "GET" })
  .middleware([publicServerFnCache(PUBLIC_EDGE_CACHE)])
  .handler(async (): Promise<PackedQuiz | null> => {
    const catalog = await sharedCatalog();
    if (!catalog) return null;
    let quiz = packed.get(catalog);
    if (!quiz) {
      quiz = packQuiz(catalog.quizItems(), colours);
      packed.set(catalog, quiz);
    }
    return quiz;
  });

/** The wallpapers behind the game's guesses, in the order asked for. */
export const getQuizCards = createServerFn({ method: "GET" })
  .validator(z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(12) }))
  .handler(async ({ data }): Promise<WallpaperCard[]> => {
    const catalog = await sharedCatalog();
    return catalog ? catalog.cardsByIds(data.ids, "wallpaper").map((row) => mapCard(row)) : [];
  });
