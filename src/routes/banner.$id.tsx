import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { Download, LayoutGrid } from "lucide-react";
import { useState } from "react";
import { BannerGrid } from "@/components/banner-grid";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { DownloadSheet } from "@/components/download-sheet";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { tileRects } from "@/lib/banner-tiles";
import { brand, HOME_PATH } from "@/lib/brand";
import { PUBLIC_DOCUMENT_CACHE } from "@/lib/cache-headers";
import {
  bannerCategoryPath,
  bannerPath,
  breadcrumbJsonLd,
  imageObjectJsonLd,
  pageHead,
  withBrandSuffix,
} from "@/lib/seo";
import { getBanner, getSeoRedirect } from "@/lib/server/api";
import { formatBytes } from "@/lib/utils";

export const Route = createFileRoute("/banner/$id")({
  loader: async ({ params }) => {
    const requestedId = params.id.trim();
    if (!requestedId || requestedId === "null" || requestedId === "undefined") {
      throw redirect({ href: "/banners", replace: true, statusCode: 302 });
    }
    const alias = await getSeoRedirect({ data: { path: `/banner/${requestedId}` } });
    if (alias?.to_path && alias.to_path !== `/banner/${requestedId}`) {
      throw redirect({ href: alias.to_path, statusCode: alias.status || 301 });
    }
    const data = await getBanner({ data: { id: requestedId } });
    if (data.status === "gone") {
      throw new Response("Gone", { status: 410, statusText: "Gone", headers: { "X-Robots-Tag": "noindex, nofollow" } });
    }
    if (!data.banner) throw notFound();
    if (data.canonicalSlug && data.canonicalSlug !== requestedId) {
      throw redirect({ href: bannerPath(data.canonicalSlug), replace: true, statusCode: 301 });
    }
    return data;
  },
  headers: () => ({ "Cache-Control": PUBLIC_DOCUMENT_CACHE }),
  staleTime: 30_000,
  head: ({ loaderData }) => {
    const banner = loaderData?.banner;
    if (!banner) return pageHead({ title: brand.name, description: brand.positioning, path: "/banners", noindex: true });
    const path = banner.canonicalPath?.startsWith("/banner/") ? banner.canonicalPath : bannerPath(banner.slug || banner.id);
    const title = banner.seoTitle?.trim()
      ? withBrandSuffix(banner.seoTitle.trim())
      : `${banner.title} TikTok Banner | ${brand.name}`;
    const description =
      banner.seoDescription?.trim() ||
      banner.description?.trim() ||
      `Free ${banner.title} TikTok banner. Download it full size for your profile background or as three tiles for a pinned 3-post banner.`;
    return pageHead({
      title,
      description,
      path,
      image: banner.previewUrl,
      imageAlt: banner.altText || `${banner.title} TikTok banner`,
      robots: banner.robots,
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "TikTok banners", path: "/banners" },
          { name: banner.categoryName, path: bannerCategoryPath(banner.categorySlug) },
          { name: banner.title, path },
        ]),
        imageObjectJsonLd({
          title: banner.title,
          description,
          image: banner.previewUrl,
          path,
          width: banner.previewWidth,
          height: banner.previewHeight,
        }),
      ],
    });
  },
  component: BannerPage,
});

function BannerPage() {
  const { banner, related } = Route.useLoaderData();
  const [mode, setMode] = useState<"full" | "tiles" | null>(null);
  if (!banner) return null;

  // Where the three tiles are cut, as percentages of the preview.
  const rects = tileRects(banner.width || 3240, banner.height || 1920);
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  const W = banner.width || 3240;
  const H = banner.height || 1920;

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
        <Breadcrumbs
          items={[
            { name: "Home", href: HOME_PATH },
            { name: "TikTok banners", href: "/banners" },
            { name: banner.categoryName, href: bannerCategoryPath(banner.categorySlug) },
            { name: banner.title },
          ]}
        />

        <figure className="mt-5">
          <div className="relative overflow-hidden rounded-2xl bg-elevated ring-1 ring-border">
            <img
              src={banner.previewUrl}
              alt={banner.altText || `${banner.title} TikTok banner`}
              width={banner.previewWidth}
              height={banner.previewHeight}
              fetchPriority="high"
              className="block h-auto w-full"
            />
            {/* Cut lines for the 3-post version. */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div
                className="absolute border border-dashed border-white/50"
                style={{
                  left: pct(rects[0].x, W),
                  top: pct(rects[0].y, H),
                  width: pct(rects[0].w * 3, W),
                  height: pct(rects[0].h, H),
                }}
              >
                <div className="absolute inset-y-0 left-1/3 border-l border-dashed border-white/50" />
                <div className="absolute inset-y-0 left-2/3 border-l border-dashed border-white/50" />
              </div>
            </div>
          </div>
          <figcaption className="mt-2 text-xs text-subtle">
            Dashed lines show where the 3-tile version is cut. On your profile, your photo and username sit over part of the
            background, so keep the main subject clear of the centre-left.
          </figcaption>
        </figure>

        <div className="mt-6 lg:flex lg:items-start lg:justify-between lg:gap-10">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl text-fg sm:text-4xl">{banner.title}</h1>
            <p className="mt-1 text-sm text-subtle">
              {banner.categoryName} · {banner.width} × {banner.height}
              {banner.fileSizeBytes ? ` · ${formatBytes(banner.fileSizeBytes)}` : ""}
            </p>
            {banner.description ? (
              <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">{banner.description}</p>
            ) : null}
          </div>

          <div className="mt-6 grid gap-2 sm:grid-cols-2 lg:mt-0 lg:w-80 lg:grid-cols-1">
            <Button className="h-12 rounded-full" onClick={() => setMode("full")}>
              <Download className="size-4" />
              Download banner
            </Button>
            <Button variant="secondary" className="h-12 rounded-full" onClick={() => setMode("tiles")}>
              <LayoutGrid className="size-4" />
              Download as 3 tiles
            </Button>
            <p className="text-xs leading-relaxed text-subtle sm:col-span-2 lg:col-span-1">
              Full banner: for TikTok’s profile background. 3 tiles: for a pinned 3-post banner if your account doesn’t
              have the background option yet.
            </p>
          </div>
        </div>

        {related.length > 0 ? (
          <section className="mt-14" aria-labelledby="more-banners">
            <div className="mb-4 flex items-end justify-between gap-3">
              <h2 id="more-banners" className="font-display text-2xl text-fg">More banners</h2>
              <a href="/banners" className="inline-flex min-h-11 items-center text-sm text-muted hover:text-fg">
                See all
              </a>
            </div>
            <BannerGrid items={related} />
          </section>
        ) : null}

        <SiteFooter />
      </main>
      <BottomNav />

      <DownloadSheet
        open={mode !== null}
        onClose={() => setMode(null)}
        wallpaperId={banner.id}
        accessType={banner.accessType}
        isPremiumUser={false}
        deviceType={banner.deviceType}
        splitTiles={mode === "tiles"}
        variant="banner"
      />
    </>
  );
}
