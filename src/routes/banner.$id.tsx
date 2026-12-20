import { createFileRoute, notFound, redirect, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Download, LayoutGrid, Share2 } from "lucide-react";
import { useState } from "react";
import { showActionToast } from "@/components/action-toast";
import { BannerGrid } from "@/components/banner-grid";
import { HomeButton, KeepBrowsing } from "@/components/item-nav";
import { SoftLink } from "@/components/soft-link";
import { bannerHeroSrcSet, cardSource, originalSafeImage, fallBackToThumbnail } from "@/lib/wallpaper-card-media";
import { DesktopNav } from "@/components/bottom-nav";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { DownloadSheet } from "@/components/download-sheet";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { tileRects } from "@/lib/banner-tiles";
import { brand, HOME_PATH } from "@/lib/brand";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import {
  bannerCategoryPath,
  bannerPath,
  breadcrumbJsonLd,
  pfpPath,
  imageObjectJsonLd,
  pageHead,
  withBrandSuffix,
} from "@/lib/seo";
import { getBanner, getSeoRedirect } from "@/lib/server/api";
import { formatBytes, formatCount } from "@/lib/utils";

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
  headers: () => publicDocumentHeaders(),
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

/** Banners wider than this get a "Phone size" copy this wide. */
const PHONE_BANNER_WIDTH = 1600;
const PHONE_SIZE_FROM_WIDTH = 1800;

/**
 * Rough size of the phone copy: JPEG bytes scale with pixel count. Shown with
 * "about", since the real file is made when it is downloaded.
 */
function phoneSizeEstimate(fileSizeBytes: number, width: number): number {
  if (!fileSizeBytes || !width) return 0;
  const ratio = (PHONE_BANNER_WIDTH / width) ** 2;
  return Math.max(120 * 1024, Math.round(fileSizeBytes * ratio * 1.15));
}

function BannerPage() {
  const { banner, related, pfps } = Route.useLoaderData();
  const [mode, setMode] = useState<"full" | "tiles" | null>(null);
  const W = banner?.width || 3240;
  const H = banner?.height || 1920;
  const hasPhoneSize = W > PHONE_SIZE_FROM_WIDTH;
  const [fileSize, setFileSize] = useState<"phone" | "full">(hasPhoneSize ? "phone" : "full");
  const navigate = useNavigate();
  if (!banner) return null;

  function goBack() {
    // Step back only within this site; a visitor from a search or a shared
    // link goes to the banner's theme instead of leaving the site.
    let inSite = false;
    try {
      inSite = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
    } catch {
      inSite = false;
    }
    const index = (window.history.state as { __TSR_index?: number } | null)?.__TSR_index;
    if (window.history.length > 1 && (inSite || (typeof index === "number" && index > 0))) {
      window.history.back();
      return;
    }
    void navigate({ href: bannerCategoryPath(banner!.categorySlug) });
  }

  async function share() {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: banner!.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      showActionToast("Link copied");
    } catch {
      // A cancelled share stays quiet.
    }
  }

  // Where the three tiles are cut, as percentages of the preview.
  const rects = tileRects(W, H);
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  const phoneH = Math.round((H * PHONE_BANNER_WIDTH) / W);
  const phoneBytes = phoneSizeEstimate(banner.fileSizeBytes, W);
  const usePhone = hasPhoneSize && fileSize === "phone";
  const chosenSize = usePhone
    ? `about ${formatBytes(phoneBytes)}`
    : banner.fileSizeBytes
      ? formatBytes(banner.fileSizeBytes)
      : `${W} × ${H}`;
  const downloads = banner.downloadCount > 0
    ? `${formatCount(banner.downloadCount)} download${banner.downloadCount === 1 ? "" : "s"}`
    : null;

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-6xl px-4 pb-32 pt-[calc(env(safe-area-inset-top)+0.75rem)] sm:pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
        {/* Phones: the same Back, Home and Share buttons as wallpaper and PFP pages. */}
        <div className="flex items-center gap-1 sm:hidden">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="mw-glass-button grid size-11 place-items-center rounded-full text-fg"
          >
            <ChevronLeft className="size-5" />
          </button>
          <div className="mr-auto pl-1">
            <HomeButton />
          </div>
          <button
            type="button"
            onClick={() => void share()}
            aria-label="Share banner"
            className="mw-glass-button grid size-11 place-items-center rounded-full text-fg"
          >
            <Share2 className="size-5" strokeWidth={1.75} />
          </button>
        </div>
        <div className="hidden sm:block">
        <Breadcrumbs
          items={[
            { name: "Home", href: HOME_PATH },
            { name: "TikTok banners", href: "/banners" },
            { name: banner.categoryName, href: bannerCategoryPath(banner.categorySlug) },
            { name: banner.title },
          ]}
        />
        </div>

        {/* Title and download first, as on wallpaper and PFP pages. */}
        <div className="mt-3 sm:mt-4 lg:flex lg:items-end lg:justify-between lg:gap-10">
          <div className="min-w-0 max-w-2xl">
            <h1 className="font-display text-[1.75rem] leading-tight text-fg sm:text-4xl">{banner.title}</h1>
            <p className="mt-1 text-sm text-subtle">
              {banner.categoryName} · {W} × {H}
              {banner.fileSizeBytes ? ` · ${formatBytes(banner.fileSizeBytes)}` : ""}
              {downloads ? ` · ${downloads}` : ""}
            </p>
          </div>

          <div className="mt-4 lg:mt-0 lg:w-96 lg:shrink-0">
            {hasPhoneSize ? (
              <div role="radiogroup" aria-label="File size" className="mb-2 grid grid-cols-2 gap-2">
                <SizeChoice
                  checked={fileSize === "phone"}
                  onSelect={() => setFileSize("phone")}
                  label="Phone size"
                  detail={`About ${formatBytes(phoneBytes)}`}
                  sub={`${PHONE_BANNER_WIDTH} × ${phoneH}`}
                />
                <SizeChoice
                  checked={fileSize === "full"}
                  onSelect={() => setFileSize("full")}
                  label="Full size"
                  detail={banner.fileSizeBytes ? formatBytes(banner.fileSizeBytes) : "Original"}
                  sub={`${W} × ${H}`}
                />
              </div>
            ) : null}
            <div className="hidden gap-2 sm:grid sm:grid-cols-2">
              <Button className="mw-download-cta h-12 rounded-full" onClick={() => setMode("full")}>
                <Download className="mw-dl-arrow size-4" />
                Download banner
              </Button>
              <Button variant="secondary" className="h-12 rounded-full" onClick={() => setMode("tiles")}>
                <LayoutGrid className="size-4" />
                Download as 3 tiles
              </Button>
            </div>
          </div>
        </div>

        <figure className="mt-5">
          <div className="relative overflow-hidden rounded-2xl bg-elevated ring-1 ring-border">
            <img
              src={originalSafeImage(banner.previewUrl)}
              srcSet={bannerHeroSrcSet(banner.previewUrl, banner.previewWidth) ?? undefined}
              onError={(event) => {
                // A resized copy that failed: use the plain preview instead.
                const img = event.currentTarget;
                if (!img.srcset && img.getAttribute("src") === banner.previewUrl) return;
                img.removeAttribute("srcset");
                img.src = banner.previewUrl;
              }}
              sizes="(min-width: 1152px) 1120px, calc(100vw - 2rem)"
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
          <figcaption className="mt-2 text-xs leading-relaxed text-subtle">
            Dashed lines show where the 3 tiles are cut.
            <span className="hidden sm:inline"> On your profile, your photo and username sit over part of the background, so keep the main subject clear of the centre-left.</span>
          </figcaption>
        </figure>

        <div className="mt-6 max-w-2xl">
          {banner.description ? (
            <p className="text-sm leading-relaxed text-muted sm:text-base">{banner.description}</p>
          ) : null}
          <p className="mt-3 text-xs leading-relaxed text-subtle">
            Full banner: for TikTok’s profile background. 3 tiles: for a pinned 3-post banner if your account doesn’t
            have the background option yet.{hasPhoneSize ? " Phone size is plenty for TikTok and saves data." : ""}
          </p>
          <a
            href="/create?format=banner&from=banner_page"
            className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-fg underline-offset-4 hover:underline"
          >
            Make your own banner with your words
          </a>
        </div>

        {pfps.length > 0 ? (
          <section className="mt-10 sm:mt-12" aria-labelledby="matching-pfps">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <h2 id="matching-pfps" className="font-display text-xl text-fg sm:text-2xl">Matching profile pictures</h2>
                <p className="mt-0.5 text-xs text-subtle">Pair this banner with a PFP in the same style</p>
              </div>
              <SoftLink href="/pfps" className="inline-flex min-h-11 items-center text-sm text-muted hover:text-fg">
                All PFPs
              </SoftLink>
            </div>
            <ul className="grid grid-cols-4 gap-3 sm:flex sm:flex-wrap sm:gap-4">
              {pfps.map((card) => (
                <li key={card.id} className="min-w-0 sm:w-24">
                  <SoftLink href={pfpPath(card.slug || card.id)} className="group block text-center" title={card.title}>
                    <span className="block aspect-square overflow-hidden rounded-full bg-surface ring-1 ring-border transition-transform group-hover:scale-105">
                      <img
                        src={cardSource(card)}
                        onError={(event) => fallBackToThumbnail(event.currentTarget, card.thumbnailUrl)}
                        alt={card.altText || card.title}
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover"
                      />
                    </span>
                    <span className="mt-1.5 block truncate text-xs text-muted group-hover:text-fg">{card.title}</span>
                  </SoftLink>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {related.length > 0 ? (
          <section className="mt-10 sm:mt-12" aria-labelledby="more-banners">
            <div className="mb-4 flex items-end justify-between gap-3">
              <h2 id="more-banners" className="font-display text-xl text-fg sm:text-2xl">
                Related banners
              </h2>
              <SoftLink
                href={bannerCategoryPath(banner.categorySlug)}
                className="inline-flex min-h-11 shrink-0 items-center text-sm text-muted hover:text-fg"
              >
                More
              </SoftLink>
            </div>
            <BannerGrid items={related} />
          </section>
        ) : null}

        <KeepBrowsing />

        <SiteFooter />
      </main>

      {/* Phones: download stays in reach while scrolling. */}
      <div className="mw-glass mw-glass-nav fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 sm:hidden">
        <div className="mx-auto flex max-w-md items-center gap-2">
          <Button className="mw-download-cta h-12 min-w-0 flex-1 rounded-full" onClick={() => setMode("full")}>
            <Download className="mw-dl-arrow size-4 shrink-0" />
            <span className="flex min-w-0 flex-col items-start leading-tight">
              <span>Download</span>
              <span className="truncate text-[11px] font-normal opacity-70">
                {usePhone ? "Phone size" : "Full size"} · {chosenSize}
              </span>
            </span>
          </Button>
          <Button variant="secondary" className="h-12 shrink-0 rounded-full px-4" onClick={() => setMode("tiles")}>
            <LayoutGrid className="size-4" />
            3 tiles
          </Button>
        </div>
      </div>

      <DownloadSheet
        open={mode !== null}
        onClose={() => setMode(null)}
        wallpaperId={banner.id}
        deviceType={banner.deviceType}
        splitTiles={mode === "tiles"}
        variant="banner"
        kind="banner"
        phoneWidth={usePhone ? PHONE_BANNER_WIDTH : null}
      />
    </>
  );
}

function SizeChoice({
  checked,
  onSelect,
  label,
  detail,
  sub,
}: {
  checked: boolean;
  onSelect: () => void;
  label: string;
  detail: string;
  sub: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={`min-h-14 rounded-2xl px-3 py-2 text-left ring-1 transition-colors ${
        checked ? "bg-fg/10 ring-fg/60" : "bg-elevated ring-border hover:ring-fg/30"
      }`}
    >
      <span className="block text-sm font-medium text-fg">{label}</span>
      <span className="block text-xs leading-snug text-muted">{detail}</span>
      <span className="block text-xs leading-snug text-subtle">{sub}</span>
    </button>
  );
}
