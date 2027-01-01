// TEST COPY ONLY, never ship. Fills this copy's own empty storage with made-up designs once, and tries saves that meet.
import { createFileRoute } from "@tanstack/react-router";
import packs from "@/lib/pro-demo-data.json";
import { emptyEarlyPack, EMPTY_CATALOG, type ProItem } from "@/lib/pro/catalog";
import { withNames } from "@/lib/pro/naming";
import { addEarly, returnToGallery } from "@/lib/pro/gallery";
import { earlyPages, EARLY_PACK, moreEarly } from "@/lib/pro/catalog";
import type { ProBucket } from "@/lib/pro/store";
import { fileLink, holdCatalog, proStore } from "@/lib/server/pro.server";
import { publishMarked } from "@/lib/server/pro-gallery.server";

export const Route = createFileRoute("/pro-store-check")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const store = await proStore();
        if (!store) return Response.json({ error: "no storage" }, { status: 503 });
        const shelf = store.shelf();
        const job = new URL(request.url).searchParams.get("job");
        if (job === "mark") {
          const { env } = (await import(/* @vite-ignore */ "cloudflare:workers")) as unknown as { env: { ASSETS: { fetch(url: string): Promise<Response> }; WALLPAPER_FILES: ProBucket } };
          const { markItem } = await import("@/lib/server/pro-gallery.server");
          const bytes = await (await env.ASSETS.fetch("https://assets.local/pro-samples/violetdunes01-marked.jpg")).arrayBuffer();
          const at = async () => (await store.catalog()).packs.find((pack) => pack.id === EARLY_PACK)!.items[0]!;
          const there = async (url?: string) => Boolean(url && (await env.WALLPAPER_FILES.get(new URL(url).pathname.slice(1))));
          const before = await at();
          const version = (before.mark ?? 0) + 1;
          await markItem(store, before.id, bytes, version);
          const after = await at();
          const again = await markItem(store, before.id, bytes, version);
          const last = await at();
          return Response.json({ changed: after.marked !== before.marked, mark: after.mark, oldThere: await there(before.marked), newThere: await there(after.marked), again, sameAfterAgain: last.marked === after.marked });
        }
        if (job === "early" || job === "open") {
          const { env } = (await import(/* @vite-ignore */ "cloudflare:workers")) as unknown as { env: { ASSETS: { fetch(url: string): Promise<Response> }; WALLPAPER_FILES: ProBucket } };
          const started = Date.now();
          if (job === "open") {
            // The gallery's own rows are tried elsewhere: this copy has no database.
            const catalog = await store.catalog();
            const items = catalog.packs.find((pack) => pack.id === EARLY_PACK)?.items.slice(0, 20) ?? [];
            const back = await returnToGallery(store, env.WALLPAPER_FILES, { hide: async () => undefined, show: async () => undefined }, items);
            const left = (await store.catalog()).packs.find((pack) => pack.id === EARLY_PACK)?.items.length;
            return Response.json({ opened: back.length, left, took: Date.now() - started, filesStillThere: (await Promise.all(back.map((item) => env.WALLPAPER_FILES.get(item.from!.files[0]!)))).filter(Boolean).length });
          }
          // Drops what an earlier try left behind, then uploads 24 the way a bulk upload does, four at a time.
          await store.changeCatalog((now) => ({ ...now, opened: [], packs: now.packs.filter((pack) => pack.id !== EARLY_PACK) }));
          const art = packs.flatMap((pack) => pack.items) as ProItem[];
          const names = ["Peach Silk", "Aurora Line", "Night Silk", "Mint Marbles", "Sunset Rings", "Moon Orbs", "Desert Noon", "Violet Dunes"];
          const one = async (index: number) => {
            const item = art.find((entry) => entry.title === names[index % names.length]) ?? art[index % art.length]!;
            const read = async (kind: string) => (await env.ASSETS.fetch(`https://assets.local/pro-samples/${item.id}-${kind}.jpg`)).arrayBuffer();
            const id = `early${crypto.randomUUID().replaceAll("-", "").slice(0, 11)}`;
            const title = `${item.title} ${index + 1}`;
            const slug = `test-${title.toLowerCase().replaceAll(" ", "-")}`;
            const files = [`originals/${id}.jpg`, `previews/${id}.jpg`, `thumbs/${id}.jpg`];
            const [preview, card] = await Promise.all([read("preview"), read("card")]);
            await Promise.all([env.WALLPAPER_FILES.put(files[0]!, preview), env.WALLPAPER_FILES.put(files[1]!, preview), env.WALLPAPER_FILES.put(files[2]!, card)]);
            const { from: _from, opensAt: _opens, ...rest } = item;
            return addEarly(store, {
              ...rest, id, title, named: true, marked: await publishMarked(id, await read("marked")), addedAt: Date.now() + index,
              page: { about: "Soft shapes in calm evening colors, made to keep your icons easy to read.", alt: title, seoTitle: "", keyword: `${item.title.toLowerCase()} phone wallpaper`, device: "phone", category: { id: "abstract", name: "Abstract", slug: "abstract" } },
              from: { wallpaperId: `made-up-${index}`, path: `/wallpaper/${slug}`, files, moved: false },
            }, Date.now());
          };
          const added: boolean[] = [];
          for (let at = 0; at < 24; at += 4) added.push(...(await Promise.all([0, 1, 2, 3].map((lane) => one(at + lane).then(Boolean, () => false)))));
          const catalog = holdCatalog(await store.catalog());
          const first = moreEarly(catalog, 0)[0]!;
          return Response.json({ added: added.filter(Boolean).length, took: Date.now() - started, catalogKB: Math.round(JSON.stringify(catalog).length / 1024), pages: earlyPages(catalog).slice(0, 2).map((page) => page.path), file: fileLink(first.id, "full", 30), noLink: `/api/pro/file/${first.id}/full` });
        }
        const before = await shelf.get("check.json");
        if (before) return new Response(await before.text(), { headers: { "Content-Type": "application/json" } });
        const { env } = (await import(/* @vite-ignore */ "cloudflare:workers")) as unknown as { env: { ASSETS: { fetch(url: string): Promise<Response> } } };
        const items = packs.flatMap((pack) => pack.items) as ProItem[];
        for (const item of items) {
          const read = async (kind: string) => ({ bytes: await (await env.ASSETS.fetch(`https://assets.local/pro-samples/${item.id}-${kind}.jpg`)).arrayBuffer(), mime: "image/jpeg" });
          const preview = await read("preview");
          await store.saveFiles(item.id, { full: preview, preview, card: await read("card") });
        }
        const early = items.pop()!;
        const id = "testpack0001";
        await store.changeCatalog(() => ({
          ...EMPTY_CATALOG,
          open: true,
          joinUrl: "https://www.patreon.com/example/membership",
          campaignId: "1",
          tiers: [{ id: "10", title: "MrWallpaper Pro", amountCents: 300 }],
          proTierIds: ["10"],
          packs: [
            { id, title: "MOTIVATIONAL", about: "", published: false, createdAt: 1, items },
            { ...emptyEarlyPack(), items: [{ ...early, opensAt: Date.now() + 2 * 86_400_000, from: { wallpaperId: "made-up", path: "/x", files: [], moved: true } }] },
          ],
        }));
        // A name, a line and "Switched on", all sent in the same moment.
        const edit = (change: object) => store.changeCatalog((now) => ({ ...now, packs: now.packs.map((pack) => (pack.id === id ? { ...pack, ...change } : pack)) }));
        const started = Date.now();
        const saves = await Promise.allSettled([edit({ title: "First name" }), edit({ about: "A line." }), edit({ published: true })]);
        const met = (await store.catalog()).packs.find((pack) => pack.id === id)!;
        const names = { title: "Soft Light", about: "Smooth dunes, silk folds and glowing rings in calm evening colors.", designs: {} };
        await store.changeCatalog((now) => withNames(now, id, names));
        const end = (await store.catalog()).packs.find((pack) => pack.id === id)!;
        const result = JSON.stringify({
          together: saves.map(({ status }) => status),
          kept: { title: met.title, about: met.about, on: met.published },
          took: Date.now() - started,
          afterNames: { title: end.title, on: end.published, designs: end.items.length },
        });
        await shelf.put("check.json", result);
        return new Response(result, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
      },
    },
  },
});
