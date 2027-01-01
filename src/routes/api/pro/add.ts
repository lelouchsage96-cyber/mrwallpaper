import { createFileRoute } from "@tanstack/react-router";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
import { requireUserId } from "@/lib/auth/verify.server";
import { EARLY_DAYS, EARLY_PACK, emptyEarlyPack, sniffImage, validBlur, type ProItem } from "@/lib/pro/catalog";
import { holdCatalog, isAdmin, proStore } from "@/lib/server/pro.server";
import { candidate, publishMarked, removeMarked, settle } from "@/lib/server/pro-gallery.server";
import { MAX_ORIGINAL_BYTES } from "@/lib/upload-limit";

const MAX_SMALL_BYTES = 2 * 1024 * 1024;
const no = (error: string, status: number) => Response.json({ error }, { status });

async function picture(form: FormData, name: string, max: number) {
  const file = form.get(name);
  if (!(file instanceof File) || file.size < 1 || file.size > max) return null;
  const bytes = await file.arrayBuffer();
  const mime = sniffImage(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)));
  return mime && { bytes, mime };
}

/**
 * Adds one design to a pack: the full file plus the smaller ones the admin's browser made.
 * With `wallpaper`, the design is one from the free gallery that becomes Pro, or
 * in the early pack one that goes there in a few days.
 */
export const Route = createFileRoute("/api/pro/add")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let userId: string;
        try {
          assertSameSiteRequest();
          userId = await requireUserId();
        } catch {
          return no("auth", 401);
        }
        if (!(await isAdmin(userId))) return no("forbidden", 403);
        const store = await proStore();
        if (!store) return no("storage", 503);
        if (Number(request.headers.get("content-length")) > MAX_ORIGINAL_BYTES + 4 * MAX_SMALL_BYTES) return no("size", 413);
        try {
          const form = await request.formData();
          const [full, preview, card, marked] = await Promise.all([
            picture(form, "full", MAX_ORIGINAL_BYTES),
            picture(form, "preview", MAX_SMALL_BYTES),
            picture(form, "card", MAX_SMALL_BYTES),
            picture(form, "marked", MAX_SMALL_BYTES),
          ]);
          const text = (name: string) => String(form.get(name) ?? "").trim();
          const width = Number(text("width"));
          const height = Number(text("height"));
          const blur = text("blur");
          const packId = text("pack");
          if (!full || preview?.mime !== "image/jpeg" || card?.mime !== "image/jpeg" || marked?.mime !== "image/jpeg" || !validBlur(blur)) {
            return no("type", 400);
          }
          if (!(width >= 8 && width <= 20_000 && height >= 8 && height <= 20_000)) return no("type", 400);

          const wallpaperId = text("wallpaper");
          const early = packId === EARLY_PACK;
          // Without the gallery's side there is nothing that could open later.
          if (early && !wallpaperId) return no("type", 400);
          const source = wallpaperId ? await candidate(wallpaperId, userId) : null;
          if (typeof source === "string") return no(source, 409);

          const id = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
          const item: ProItem = {
            id,
            title: text("title").slice(0, 80) || "Untitled",
            width: Math.round(width),
            height: Math.round(height),
            bytes: full.bytes.byteLength,
            mime: full.mime,
            blur,
            marked: await publishMarked(id, marked.bytes),
            addedAt: Date.now(),
            ...(source ? { from: source.from } : {}),
          };
          await store.saveFiles(item.id, { full, preview, card });
          let added = false;
          const next = await store.changeCatalog((catalog) => {
            const twice = catalog.packs.some((pack) => pack.items.some((entry) => wallpaperId && entry.from?.wallpaperId === wallpaperId));
            added = false;
            if (twice) return catalog;
            const packs = early && !catalog.packs.some((pack) => pack.id === EARLY_PACK) ? [...catalog.packs, emptyEarlyPack()] : catalog.packs;
            const opensAt = Date.now() + (catalog.earlyDays ?? EARLY_DAYS) * 24 * 60 * 60_000;
            return {
              ...catalog,
              packs: packs.map((pack) => {
                if (pack.id !== packId) return pack;
                added = true;
                return { ...pack, items: [...pack.items, early ? { ...item, opensAt } : item] };
              }),
            };
          });
          holdCatalog(next);
          if (!added) {
            await Promise.all([store.deleteFiles(item.id), removeMarked(item)]);
            return no("pack", 404);
          }
          // It is in the pack by now. A move that fails is tried again on the next change.
          await settle(store, next).catch((error: unknown) => console.error("[pro] move", error));
          return Response.json({ item });
        } catch (error) {
          console.error("[pro] add", error);
          return no("store", 500);
        }
      },
    },
  },
});
