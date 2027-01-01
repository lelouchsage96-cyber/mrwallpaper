import { createFileRoute } from "@tanstack/react-router";
import { downloadName, findItem, ITEM_ID, weeklyItem } from "@/lib/pro/catalog";
import { fileSignatureOk } from "@/lib/pro/secrets";
import { FILE_KINDS, type FileKind } from "@/lib/pro/store";
import { checkedCatalog, proStore, siteSecret } from "@/lib/server/pro.server";
import { earlyFile } from "@/lib/server/pro-gallery.server";

const missing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * One picture of a Pro design. This week's free design is open to everyone;
 * anything else needs a signed link, which only someone with Pro is given.
 * No sign-in is looked up here, so pictures never touch the database.
 */
export const Route = createFileRoute("/api/pro/file/$id/$kind")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const kind = params.kind as FileKind;
        if (!ITEM_ID.test(params.id) || !FILE_KINDS.includes(kind)) return missing();
        try {
          const store = await proStore();
          const signed = fileSignatureOk(siteSecret(), `${params.id}/${kind}`, new URL(request.url).searchParams, Date.now());
          const found = await checkedCatalog((catalog) => {
            const match = catalog && findItem(catalog, params.id);
            if (!match) return null;
            return signed || (catalog.open && weeklyItem(catalog, Date.now())?.id === params.id) ? match : null;
          });
          if (!found || !store) return missing();
          const early = found.item.opensAt !== undefined && found.item.from;
          const file = await (early ? earlyFile(early, kind) : store.file(params.id, kind));
          if (!file) return missing();
          const full = kind === "full";
          return new Response(file.body, {
            headers: {
              "Content-Type": full ? found.item.mime : "image/jpeg",
              "Content-Length": String(file.size),
              ...(full ? { "Content-Disposition": `attachment; filename="${downloadName(found.item)}"` } : {}),
              // Kept by this browser only, never by a shared cache.
              "Cache-Control": full ? "private, no-store" : "private, max-age=3000",
              "X-Content-Type-Options": "nosniff",
              "X-Robots-Tag": "noindex, nofollow",
            },
          });
        } catch (error) {
          console.error("[pro] file", error);
          // It's there, the storage just didn't answer.
          return new Response("Try again", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "2" } });
        }
      },
    },
  },
});
