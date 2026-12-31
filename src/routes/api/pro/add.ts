import { createFileRoute } from "@tanstack/react-router";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
import { requireUserId } from "@/lib/auth/verify.server";
import { sniffImage, validBlur, type ProItem } from "@/lib/pro/catalog";
import { holdCatalog, isAdmin, proStore } from "@/lib/server/pro.server";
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

/** Adds one design to a pack: the full file plus the two smaller ones and the blurred one the admin's browser made. */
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
        if (Number(request.headers.get("content-length")) > MAX_ORIGINAL_BYTES + 3 * MAX_SMALL_BYTES) return no("size", 413);
        try {
          const form = await request.formData();
          const [full, preview, card] = await Promise.all([
            picture(form, "full", MAX_ORIGINAL_BYTES),
            picture(form, "preview", MAX_SMALL_BYTES),
            picture(form, "card", MAX_SMALL_BYTES),
          ]);
          const text = (name: string) => String(form.get(name) ?? "").trim();
          const width = Number(text("width"));
          const height = Number(text("height"));
          const blur = text("blur");
          const packId = text("pack");
          if (!full || preview?.mime !== "image/jpeg" || card?.mime !== "image/jpeg" || !validBlur(blur)) return no("type", 400);
          if (!(width >= 8 && width <= 20_000 && height >= 8 && height <= 20_000)) return no("type", 400);

          const item: ProItem = {
            id: crypto.randomUUID().replaceAll("-", "").slice(0, 16),
            title: text("title").slice(0, 80) || "Untitled",
            width: Math.round(width),
            height: Math.round(height),
            bytes: full.bytes.byteLength,
            mime: full.mime,
            blur,
            addedAt: Date.now(),
          };
          await store.saveFiles(item.id, { full, preview, card });
          let added = false;
          const next = await store.changeCatalog((catalog) => {
            added = false;
            return {
              ...catalog,
              packs: catalog.packs.map((pack) => {
                if (pack.id !== packId) return pack;
                added = true;
                return { ...pack, items: [...pack.items, item] };
              }),
            };
          });
          holdCatalog(next);
          if (!added) {
            await store.deleteFiles(item.id);
            return no("pack", 404);
          }
          return Response.json({ item });
        } catch (error) {
          console.error("[pro] add", error);
          return no("store", 500);
        }
      },
    },
  },
});
