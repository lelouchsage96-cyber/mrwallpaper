import { createFileRoute } from "@tanstack/react-router";
import { PUBLIC_CACHE_TAG, PUBLIC_EDGE_CACHE } from "@/lib/cache-headers";
import { absUrl, bannerCategoryPath, bannerPath, categoryPath, pfpCategoryPath, pfpPath, wallpaperPath } from "@/lib/seo";
import { browsePath } from "@/lib/browse-names";
import { MIN_INDEXABLE_CATEGORY_SIZE } from "@/lib/seo-discovery";
import { getBannerSitemapData, getBrowseIndex, getPfpSitemapData, getSitemapData } from "@/lib/server/api";
import { earlyPages } from "@/lib/pro/catalog";
import { visitorCatalog } from "@/lib/server/pro.server";
import { SITEMAP_DEVICE_HUB_PATHS, SITEMAP_STATIC_PATHS } from "@/lib/seo-discovery";

function esc(value: string) {
  return [...value]
    .map((ch) => {
      if (ch === "&") return "\u0026amp;";
      if (ch === "<") return "\u0026lt;";
      if (ch === ">") return "\u0026gt;";
      if (ch === '"') return "\u0026quot;";
      if (ch === "'") return "\u0026apos;";
      return ch;
    })
    .join("");
}

function safeLastmod(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : `<lastmod>${esc(date.toISOString())}</lastmod>`;
}

function urlNode(loc: string, extra = "") {
  return `<url><loc>${esc(absUrl(loc))}</loc>${extra}</url>`;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const [data, pfpData, bannerRaw, browse, pro] = await Promise.all([
          getSitemapData(),
          getPfpSitemapData().catch(() => ({ pfps: [], categories: [] })),
          getBannerSitemapData().catch(() => ({ pfps: [], categories: [] })),
          getBrowseIndex().catch(() => null),
          visitorCatalog(),
        ]);
        // The banners section stays out of the sitemap (and noindex) until it
        // has enough banners to be worth a visit; see routes/banners.index.tsx.
        const bannerData =
          bannerRaw.pfps.length >= MIN_INDEXABLE_CATEGORY_SIZE ? bannerRaw : { pfps: [], categories: [] };
        const primaryPages = [
          { path: "/", priority: "1.0" },
          { path: "/wallpapers", priority: "0.9" },
          { path: "/pfps", priority: "0.9" },
          { path: "/create", priority: "0.7" },
        ];
        const seen = new Set<string>();
        const add = (path: string, extra = "") => {
          const canonical = absUrl(path);
          if (seen.has(canonical)) return "";
          seen.add(canonical);
          return urlNode(path, extra);
        };
        const parts = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`,
          ...primaryPages.map((p) =>
            add(p.path, `<changefreq>daily</changefreq><priority>${p.priority}</priority>`),
          ),
          ...SITEMAP_STATIC_PATHS.map((p) => add(p, "<changefreq>monthly</changefreq><priority>0.3</priority>")),
          // Device hubs have no database row, so nothing else would list them.
          ...SITEMAP_DEVICE_HUB_PATHS.map((p) =>
            add(p, "<changefreq>daily</changefreq><priority>0.8</priority>"),
          ),
          ...data.categories.map((c) =>
            add(categoryPath(c.slug), "<changefreq>daily</changefreq><priority>0.8</priority>"),
          ),
          ...pfpData.categories.map((c) =>
            add(pfpCategoryPath(c.slug), "<changefreq>daily</changefreq><priority>0.8</priority>"),
          ),
          ...(bannerData.pfps.length > 0 ? [add("/banners", "<changefreq>daily</changefreq><priority>0.8</priority>")] : []),
          ...bannerData.categories.map((c) =>
            add(bannerCategoryPath(c.slug), "<changefreq>daily</changefreq><priority>0.7</priority>"),
          ),
          // The A to Z pages link every design by name; short lists are noindex.
          ...(browse
            ? ["", ...browse.lists.filter((list) => list.count >= MIN_INDEXABLE_CATEGORY_SIZE).map((list) => list.slug)].map(
                (slug) => add(browsePath(slug), "<changefreq>daily</changefreq><priority>0.6</priority>"),
              )
            : []),
          ...data.wallpapers.map((w) => {
            const image = w.image
              ? `<image:image><image:loc>${esc(absUrl(w.image))}</image:loc></image:image>`
              : "";
            return add(
              wallpaperPath(w.slug),
              `${safeLastmod(w.updated)}<changefreq>weekly</changefreq><priority>0.8</priority>${image}`,
            );
          }),
          // Members have these first, and Google can read their pages meanwhile.
          // Without the picture: the small marked one is gone once they open.
          ...earlyPages(pro).map((page) =>
            add(page.path, `${safeLastmod(new Date(page.addedAt).toISOString())}<changefreq>daily</changefreq><priority>0.8</priority>`),
          ),
          ...pfpData.pfps.map((pfp) => {
            const image = pfp.image
              ? `<image:image><image:loc>${esc(absUrl(pfp.image))}</image:loc></image:image>`
              : "";
            return add(
              pfpPath(pfp.slug),
              `${safeLastmod(pfp.updated)}<changefreq>weekly</changefreq><priority>0.8</priority>${image}`,
            );
          }),
          ...bannerData.pfps.map((banner) => {
            const image = banner.image
              ? `<image:image><image:loc>${esc(absUrl(banner.image))}</image:loc></image:image>`
              : "";
            return add(
              bannerPath(banner.slug),
              `${safeLastmod(banner.updated)}<changefreq>weekly</changefreq><priority>0.7</priority>${image}`,
            );
          }),
          `</urlset>`,
        ];
        return new Response(parts.filter(Boolean).join(""), {
          headers: {
            "content-type": "application/xml; charset=utf-8",
            // Crawlers re-check hourly; Vercel's CDN holds it for a day and the
            // publish-time invalidation (PUBLIC_CACHE_TAG) refreshes it sooner.
            "cache-control": "public, max-age=3600",
            "vercel-cdn-cache-control": PUBLIC_EDGE_CACHE,
            "vercel-cache-tag": PUBLIC_CACHE_TAG,
          },
        });
      },
    },
  },
});
