import { createFileRoute, Link, notFound, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Coffee, Laptop, Tablet, Download, Flag, Layers, Share2, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { trackEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { showActionToast } from "@/components/action-toast";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CompleteTheLook } from "@/components/complete-the-look";
import { DevicePreview, type PreviewMode } from "@/components/device-preview";
import { MakerPromoCard } from "@/components/maker-promo";
import { makerModeFor } from "@/lib/wallpaper-maker";
import { DesignNote, designHead, useDesign, type DesignView } from "@/components/design-page";
import { DownloadSheet } from "@/components/download-sheet";
import { DownloadSizeList, DownloadSizePicker } from "@/components/download-sizes";
import { useHolidayLook } from "@/components/holiday";
import { EmptyState } from "@/components/empty-state";
import { SaveToBoardButton } from "@/components/save-to-board";
import { Button } from "@/components/ui/button";
import { WallpaperGrid } from "@/components/wallpaper-grid";
import { LockBadge, lockedSpot, type GridInsert } from "@/components/pro-tile";
import type { EarlyPage } from "@/lib/pro/catalog";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { designedFor, isLandscape, orientationOf } from "@/lib/device";
import {
  aspectLabel,
  downloadSizes,
  qualityLabel,
  screenFitSize,
  type DownloadSize,
} from "@/lib/download-sizes";
import { t } from "@/lib/i18n/en";
import { brand, HOME_PATH } from "@/lib/brand";
import {
  breadcrumbJsonLd,
  categoryPath,
  imageObjectJsonLd,
  pageHead,
  wallpaperMeta,
  wallpaperPath,
} from "@/lib/seo";
import { getSeoRedirect, getWallpaper, submitReport } from "@/lib/server/api";
import { formatBytes, formatCount, formatDate } from "@/lib/utils";
import type { WallpaperCard, WallpaperDetail } from "@/lib/types";
import { rememberRecentlyViewed } from "@/lib/recently-viewed";
import { getExploreCategoryUrl } from "@/lib/explore-links";
import { SoftLink } from "@/components/soft-link";
import { HomeButton, KeepBrowsing } from "@/components/item-nav";
import { itemHeroImage, originalSafeImage, readableCopy } from "@/lib/wallpaper-card-media";
import { depthMaskFor } from "@/lib/depth-masks";

export const Route = createFileRoute("/wallpaper/$id")({
  loader: async ({ params }) => {
    const requestedId = params.id.trim();
    if (!requestedId || requestedId === "null" || requestedId === "undefined") {
      throw redirect({ to: "/app", replace: true, statusCode: 302 });
    }
    const alias = await getSeoRedirect({ data: { path: `/wallpaper/${requestedId}` } });
    if (alias?.to_path && alias.to_path !== `/wallpaper/${requestedId}`) {
      throw redirect({ href: alias.to_path, statusCode: alias.status || 301 });
    }
    const data = await getWallpaper({ data: { id: requestedId } });
    if (data.status === "early") return data;
    if (data.status === "gone") {
      // Google treats 404 and 410 alike. A thrown Response cannot be sent to
      // the browser with the page, so visitors got an error page instead.
      throw notFound({ headers: { "X-Robots-Tag": "noindex, nofollow" } });
    }
    if (!data.wallpaper) throw notFound();
    if (data.canonicalSlug && data.canonicalSlug !== requestedId) {
      throw redirect({
        to: "/wallpaper/$id",
        params: { id: data.canonicalSlug },
        replace: true,
        statusCode: 301,
      });
    }
    return data;
  },
  // Public SEO documents are rendered as guests and can be shared at the edge.
  // Signed-in personalization is fetched separately after hydration.
  headers: () => publicDocumentHeaders(),
  staleTime: 30_000,
  head: ({ loaderData }) => {
    const early = loaderData && "early" in loaderData ? loaderData.early : null;
    if (early) return designHead(early);
    const w = loaderData?.wallpaper;
    if (!w) return pageHead({ title: brand.name, description: brand.positioning, path: "/", noindex: true });
    const meta = wallpaperMeta({
      title: w.title,
      categoryName: w.categoryName,
      deviceType: w.deviceType,
      description: w.description,
      seoTitle: w.seoTitle,
      seoDescription: w.seoDescription,
      primaryKeyword: w.primaryKeyword,
    });
    const path = w.canonicalPath || wallpaperPath(w.slug || w.id);
    return pageHead({
      title: meta.title,
      description: meta.description,
      path,
      image: w.previewUrl,
      imageAlt: w.altText,
      robots: w.robots,
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: w.categoryName, path: categoryPath(w.categorySlug) },
          { name: w.title, path },
        ]),
        imageObjectJsonLd({
          title: w.title,
          description: meta.description,
          image: w.previewUrl,
          path,
          width: w.previewWidth,
          height: w.previewHeight,
        }),
      ],
    });
  },
  component: WallpaperPage,
});

function WallpaperPage() {
  const data = Route.useLoaderData();
  return "early" in data ? <DesignDetails key={data.early.id} page={data.early} related={data.related} /> : <DetailsPage initial={data} />;
}

/** Early access and Pro designs have the same page as any wallpaper. Without Pro, the picture is the locked one and the download is the way in. */
function DesignDetails({ page, related }: { page: EarlyPage; related: WallpaperCard[] }) {
  const design = useDesign(page, related);
  return <DetailsPage initial={design.payload} design={design} />;
}

type DetailPayload = {
  wallpaper: WallpaperDetail | null;
  related: WallpaperCard[];
  moreInCategory?: WallpaperCard[];
  relatedWallpapers?: WallpaperCard[];
  relatedCategories?: Array<{ name: string; slug: string }>;
  neighbors?: { previous: WallpaperCard | null; next: WallpaperCard | null };
  /** Set on Christmas wallpapers during the season; used while that look is on. */
  christmasNeighbors?: { previous: WallpaperCard; next: WallpaperCard } | null;
  look?: { pfps: WallpaperCard[]; banners: WallpaperCard[] };
};

/** Keys typed into a field should never flip to another wallpaper. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

type Sections = {
  similar: WallpaperCard[];
  moreInCategory: WallpaperCard[];
  related: WallpaperCard[];
};

function sectionsFrom(data: DetailPayload): Sections {
  return {
    similar: data.related ?? [],
    moreInCategory: data.moreInCategory ?? [],
    related: data.relatedWallpapers ?? [],
  };
}

/**
 * "Fit my screen" only makes sense where the screen and the wallpaper match:
 * touch devices for phone and tablet wallpapers, desktops for landscape ones.
 */
function detectScreenFit(wallpaper: WallpaperDetail): DownloadSize | null {
  if (typeof window === "undefined" || !window.screen) return null;
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const landscape = wallpaper.width > wallpaper.height;
  if (!touch && !landscape) return null;
  if (touch && landscape && wallpaper.deviceType !== "tablet") return null;
  return screenFitSize({
    width: wallpaper.width,
    height: wallpaper.height,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    pixelRatio: window.devicePixelRatio || 1,
  });
}

function DetailsPage({ initial, design }: { initial: DetailPayload; design?: DesignView }) {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { user } = useCurrentUserState();
  const [loaded, setWallpaper] = useState(initial.wallpaper);
  const wallpaper = design ? initial.wallpaper : loaded;
  const locked = design ? !design.yours : false;
  const [sections, setSections] = useState<Sections>(() => sectionsFrom(initial));
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadSize, setDownloadSize] = useState<DownloadSize | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [screenFit, setScreenFit] = useState<DownloadSize | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  // Details stay folded away until someone asks for them.
  const [infoOpen, setInfoOpen] = useState(false);
  const [mode, setMode] = useState<PreviewMode>("lock");
  // Landscape wallpapers can be previewed on a tablet or a laptop. "auto"
  // picks by screen width in CSS, so the server HTML needs no guess.
  const [frame, setFrame] = useState<"auto" | "tablet" | "laptop">("auto");

  const router = useRouter();
  const christmas = useHolidayLook() === "christmas" ? (initial.christmasNeighbors ?? null) : null;
  const neighbors = christmas ?? initial.neighbors ?? { previous: null, next: null };
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  function goToNeighbor(card: WallpaperCard | null) {
    if (!card) return;
    // Replace, so Back leaves the wallpaper page instead of stepping through
    // every wallpaper flipped past.
    void navigate({ to: "/wallpaper/$id", params: { id: card.slug || card.id }, replace: true });
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (pickerOpen || downloadOpen || isTypingTarget(event.target)) return;
      const card = event.key === "ArrowLeft" ? neighbors.previous : neighbors.next;
      if (!card) return;
      event.preventDefault();
      goToNeighbor(card);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (design) return;
    // Load the neighbours' data ahead of time so a swipe feels instant.
    const cards = [neighbors.next, neighbors.previous].filter((card): card is WallpaperCard => Boolean(card));
    if (!cards.length) return;
    const timer = window.setTimeout(() => {
      for (const card of cards) {
        void router.preloadRoute({ to: "/wallpaper/$id", params: { id: card.slug || card.id } }).catch(() => undefined);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [neighbors.next?.id, neighbors.previous?.id]);

  function onPreviewTouchStart(event: TouchEvent) {
    const touch = event.touches[0];
    swipeStart.current = touch && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
  }

  function onPreviewTouchEnd(event: TouchEvent) {
    const start = swipeStart.current;
    swipeStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // A clear sideways flick; vertical drags keep scrolling the page.
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    goToNeighbor(dx < 0 ? neighbors.next : neighbors.previous);
  }

  useEffect(() => {
    setWallpaper(initial.wallpaper);
    setSections(sectionsFrom(initial));
    setMode("lock");
    setFrame("auto");
    setDownloadSize(null);
    // A design's picture gets sharper while the page is open, which starts nothing over.
  }, [id, design ? null : initial]);

  useEffect(() => {
    // Screen size is only known in the browser, so the shared HTML never
    // depends on it; the option appears after hydration.
    setScreenFit(initial.wallpaper ? detectScreenFit(initial.wallpaper) : null);
  }, [initial.wallpaper?.id]);

  useEffect(() => {
    // The cached document contains no user-specific favorites. Restore them
    // after hydration, without making shared HTML depend on session cookies.
    if (!user?.id || design) return;
    let cancelled = false;
    void getWallpaper({ data: { id } }).then((next: DetailPayload) => {
      if (cancelled || !next.wallpaper) return;
      setWallpaper(next.wallpaper);
      setSections(sectionsFrom(next));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [id, user?.id]);

  useEffect(() => {
    // A design's picture has an address of its own for each member, which soon runs out.
    if (!initial.wallpaper || design) return;
    rememberRecentlyViewed(initial.wallpaper);
    trackEvent("wallpaper_view", {
      wallpaperId: initial.wallpaper.id,
      categorySlug: initial.wallpaper.categorySlug,
    });
  }, [initial.wallpaper?.id]);

  function startDownload(size: DownloadSize | null) {
    setPickerOpen(false);
    setDownloadSize(size);
    setDownloadOpen(true);
  }

  function goBack() {
    // Only step back when the previous page was on this site. A visitor who came
    // from Google (or a shared link) would otherwise be sent off the site; give
    // them the wallpaper's collection instead.
    if (typeof window !== "undefined" && window.history.length > 1) {
      let sameOrigin = false;
      try {
        sameOrigin = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
      } catch {
        sameOrigin = false;
      }
      const inAppHistory = (window.history.state as { __TSR_index?: number } | null)?.__TSR_index;
      if (sameOrigin || (typeof inAppHistory === "number" && inAppHistory > 0)) {
        window.history.back();
        return;
      }
    }
    if (wallpaper?.categorySlug) {
      void navigate({ to: "/wallpapers/$slug", params: { slug: wallpaper.categorySlug } });
      return;
    }
    void navigate({ to: "/wallpapers" });
  }

  async function share() {
    const url = `${window.location.origin}${wallpaperPath(wallpaper?.slug || id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: wallpaper?.title ?? brand.name, url });
        if (!design) trackEvent("share", {
          wallpaperId: wallpaper?.id,
          categorySlug: wallpaper?.categorySlug,
          metadata: { method: "native" },
        });
        showActionToast("Shared");
        return;
      }
      await navigator.clipboard.writeText(url);
      if (!design) trackEvent("share", {
        wallpaperId: wallpaper?.id,
        categorySlug: wallpaper?.categorySlug,
        metadata: { method: "clipboard" },
      });
      showActionToast("Link copied");
    } catch {
      // Native share cancellation should stay quiet.
    }
  }

  if (!wallpaper) return <EmptyState title={t.errors.notFound} />;
  const browseName = design ? "Pro wallpapers" : christmas ? "Christmas wallpapers" : wallpaper.categoryName;

  const sizes = downloadSizes({ width: wallpaper.width, height: wallpaper.height, deviceType: wallpaper.deviceType });
  const originalSize = sizes[0]!;
  const allSizes = screenFit ? [screenFit, ...sizes] : sizes;
  // The main button already downloads the original; the list shows the rest.
  const fittedSizes = allSizes.filter((size) => !size.original);
  const quality = qualityLabel(wallpaper.width, wallpaper.height);
  const hasDimensions = wallpaper.width > 0 && wallpaper.height > 0;
  const relatedCategories = initial.relatedCategories ?? [];
  const makerModeRaw = makerModeFor(wallpaper);
  const makerMode = makerModeRaw === "verse" || makerModeRaw === "quote" ? makerModeRaw : null;
  const look = initial.look;

  const exploreCategoryHref = wallpaper.categorySlug ? getExploreCategoryUrl(wallpaper) : "/pro";
  // The sheets are local overlays with no history
  // entry of their own; close them so nothing lingers (body scroll lock
  // included) while the router moves to Explore.
  const leaveForExplore = () => {
    setPickerOpen(false);
    setDownloadOpen(false);
  };

  const info: Array<{ label: string; value: ReactNode }> = [
    ...(hasDimensions
      ? [
          { label: "Resolution", value: `${wallpaper.width} × ${wallpaper.height}` },
          { label: "Quality", value: quality },
          { label: "Aspect ratio", value: aspectLabel(wallpaper.width, wallpaper.height) },
          { label: "Orientation", value: orientationOf(wallpaper.width, wallpaper.height) === "landscape" ? "Landscape" : "Portrait" },
        ]
      : []),
    ...(wallpaper.fileSizeBytes > 0 ? [{ label: "File size", value: formatBytes(wallpaper.fileSizeBytes) }] : []),
    { label: "Format", value: (wallpaper.format || "jpg").toUpperCase() },
    { label: "Made for", value: designedFor(wallpaper.deviceType).replace(/^(Designed for|Available for) /, "") },
    {
      label: wallpaper.categorySlug ? "Category" : "Pack",
      value: (
        <SoftLink href={exploreCategoryHref} onClick={leaveForExplore} className="underline-offset-2 hover:text-fg hover:underline">
          {wallpaper.categoryName}
        </SoftLink>
      ),
    },
    ...(design
      ? []
      : [
          { label: "Downloads", value: formatCount(wallpaper.downloadCount) },
          { label: "Saves", value: formatCount(wallpaper.favoriteCount) },
        ]),
    ...(wallpaper.publishedAt ? [{ label: "Added", value: formatDate(wallpaper.publishedAt) }] : []),
  ];

  return (
    <div className="mx-auto max-w-7xl pb-32 pt-[env(safe-area-inset-top)] lg:pb-16">
      <div className="px-4 pt-3 lg:px-6 lg:pt-5">
        <div className="flex items-center justify-between">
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
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void share()}
              aria-label={t.wallpaper.share}
              className="mw-glass-button grid size-11 place-items-center rounded-full text-fg"
            >
              <Share2 className="size-5" strokeWidth={1.75} />
            </button>
            {design && !design.member ? null : (
              <SaveToBoardButton wallpaperId={wallpaper.id} category={wallpaper.categoryName} loginNext={`/wallpaper/${wallpaper.slug || wallpaper.id}`} />
            )}
          </div>
        </div>
        <div className="mt-3 hidden lg:block">
          <Breadcrumbs
            items={[
              { name: "Home", href: HOME_PATH },
              { name: wallpaper.categoryName, href: exploreCategoryHref, onClick: leaveForExplore },
              { name: wallpaper.title },
            ]}
          />
        </div>
      </div>

      <div className="mt-4 px-4 lg:mt-8 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)] lg:items-start lg:gap-12 lg:px-6 xl:gap-20">
        <div
          className="relative min-w-0 lg:sticky lg:top-6"
          onTouchStart={onPreviewTouchStart}
          onTouchEnd={onPreviewTouchEnd}
          onTouchCancel={() => (swipeStart.current = null)}
          {...(locked ? lockedSpot : null)}
        >
          {locked ? <LockBadge className="pointer-events-none absolute left-1/2 top-1/2 z-10 size-14 -translate-x-1/2 -translate-y-1/2 [&>svg]:size-6" /> : null}
          <NeighborArrow card={neighbors.previous} direction="previous" categoryName={browseName} />
          <NeighborArrow card={neighbors.next} direction="next" categoryName={browseName} />
          {isLandscape(wallpaper.width, wallpaper.height) ? (
            <>
              {(["tablet", "laptop"] as const).map((variant) => (
                <div
                  key={variant}
                  className={
                    frame === "auto"
                      ? variant === "tablet"
                        ? "lg:hidden"
                        : "hidden lg:block"
                      : frame === variant
                        ? undefined
                        : "hidden"
                  }
                >
                  <DevicePreview
                    src={originalSafeImage(wallpaper.previewUrl)}
                    fallbackSrc={wallpaper.previewUrl}
                    alt={wallpaper.altText || wallpaper.title}
                    mode={mode}
                    onModeChange={setMode}
                    variant={variant}
                    landscape
                  />
                </div>
              ))}
              <div
                role="radiogroup"
                aria-label="Preview on"
                className="mx-auto mt-3 flex w-fit items-center gap-1 rounded-full bg-elevated p-1 text-xs"
              >
                {(["tablet", "laptop"] as const).map((variant) => {
                  const Icon = variant === "tablet" ? Tablet : Laptop;
                  const autoActive = variant === "tablet" ? "bg-fg text-bg lg:bg-transparent lg:text-muted" : "lg:bg-fg lg:text-bg";
                  return (
                    <button
                      key={variant}
                      type="button"
                      role="radio"
                      aria-checked={frame === variant}
                      onClick={() => setFrame(variant)}
                      className={cn(
                        "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-muted transition-colors",
                        frame === "auto" ? autoActive : frame === variant && "bg-fg text-bg",
                      )}
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                      {variant === "tablet" ? "Tablet" : "Laptop"}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <DevicePreview
              src={itemHeroImage(wallpaper.previewUrl)}
              fallbackSrc={wallpaper.previewUrl}
              alt={wallpaper.altText || wallpaper.title}
              mode={mode}
              onModeChange={setMode}
              variant={wallpaper.deviceType === "tablet" ? "tablet" : "phone"}
              depthMask={depthMaskFor(wallpaper.slug)}
              contrastSrc={design ? wallpaper.thumbnailUrl : readableCopy(wallpaper.thumbnailUrl)}
            />
          )}
          {neighbors.previous || neighbors.next ? (
            <nav
              aria-label={`Browse ${browseName}`}
              className="mt-2 flex items-center justify-between gap-2 text-xs text-subtle lg:hidden"
            >
              <button
                type="button"
                aria-label={neighbors.previous ? `Previous: ${neighbors.previous.title}` : "No previous wallpaper"}
                disabled={!neighbors.previous}
                onClick={() => goToNeighbor(neighbors.previous)}
                className="grid size-11 place-items-center rounded-full text-muted disabled:opacity-30"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              {/* CSS picks the label, so it is right before the page is interactive. */}
              <span className="min-w-0 truncate">
                Swipe for more{" "}
                {initial.christmasNeighbors ? <span className="mw-holiday-christmas">Christmas wallpapers</span> : null}
                <span className={initial.christmasNeighbors ? "mw-not-christmas" : undefined}>{design ? browseName : wallpaper.categoryName}</span>
              </span>
              <button
                type="button"
                aria-label={neighbors.next ? `Next: ${neighbors.next.title}` : "No next wallpaper"}
                disabled={!neighbors.next}
                onClick={() => goToNeighbor(neighbors.next)}
                className="grid size-11 place-items-center rounded-full text-muted disabled:opacity-30"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </nav>
          ) : null}
        </div>

        <div className="pt-6 lg:pt-4">
          {design?.label}
          <h1 className="font-display text-3xl text-fg lg:text-4xl">{wallpaper.title}</h1>
          {wallpaper.description ? (
            <p className="mt-2.5 max-w-[60ch] text-pretty text-[15px] leading-relaxed text-fg/80 lg:mt-3 lg:text-base">
              {wallpaper.description}
            </p>
          ) : null}
          {/* Resolution, quality and aspect ratio live under "More wallpaper information". */}
          <p className="mt-3 text-[13px] text-muted lg:mt-4">
            {/* Opens Explore filtered to this category. The indexable
                /wallpapers/<category> pages stay linked from the JSON-LD
                breadcrumb and the related-collections list below. */}
            <SoftLink
              href={exploreCategoryHref}
              onClick={leaveForExplore}
              className="underline-offset-2 hover:text-fg hover:underline"
            >
              {wallpaper.categoryName}
            </SoftLink>
            <span> · {designedFor(wallpaper.deviceType)}</span>
            {wallpaper.downloadCount > 0 ? (
              <span>
                {" "}
                · {formatCount(wallpaper.downloadCount)} {wallpaper.downloadCount === 1 ? "download" : "downloads"}
              </span>
            ) : null}
          </p>

          {design ? <DesignNote design={design} /> : null}

          {locked ? null : (
          <section className="mt-3 lg:mt-6" aria-labelledby="download-heading">
            {/* Phones and tablets download from the sticky bar at the bottom. */}
            <div className="hidden items-center gap-2 lg:flex">
              <Button className="mw-download-cta h-12 flex-1 sm:flex-none sm:min-w-60" onClick={() => startDownload(originalSize)}>
                <Download className="mw-dl-arrow size-4" />
                Download {quality}
                {wallpaper.fileSizeBytes > 0 ? (
                  <span className="font-normal opacity-70">· {formatBytes(wallpaper.fileSizeBytes)}</span>
                ) : null}
              </Button>
              <a
                href={brand.support.kofi}
                target="_blank"
                rel="noreferrer"
                aria-label="Support MrWallpaper on Ko-fi"
                className="mw-support-button group relative hidden h-12 items-center justify-center gap-2 overflow-hidden rounded-full px-4 text-sm font-semibold text-fg transition-[transform,background-color,border-color,box-shadow] duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] lg:inline-flex"
              >
                <Coffee className="mw-support-cup relative z-10 size-4" />
                <span className="relative z-10">Support</span>
              </a>
            </div>

            {fittedSizes.length > 0 ? (
              <div className="lg:mt-5">
                {/* Phones and tablets download from the sticky bar, whose sizes
                    button opens the same list; inline rows only on desktop. */}
                <h2 id="download-heading" className="mw-ui-heading sr-only lg:not-sr-only lg:flex lg:items-center lg:gap-2 lg:text-[15px] lg:text-fg">
                  <Layers className="size-4 text-muted" aria-hidden="true" />
                  Download by size
                </h2>
                <div className="hidden lg:block">
                  <p className="mt-1 text-xs text-subtle">
                    Cropped to fit each screen exactly. Never upscaled.
                  </p>
                  <DownloadSizeList
                    className="mt-3"
                    sizes={fittedSizes.slice(0, 5)}
                    fileSizeBytes={wallpaper.fileSizeBytes}
                    onPick={startDownload}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-fg lg:mt-2",
                    fittedSizes.length <= 5 && "lg:hidden",
                  )}
                >
                  <Layers className="size-4 lg:hidden" aria-hidden="true" />
                  <span className="lg:hidden">{fittedSizes.length} more sizes</span>
                  <span className="hidden lg:inline">All {fittedSizes.length} sizes</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <h2 id="download-heading" className="sr-only">Download</h2>
            )}
          </section>
          )}

          {makerMode && !design ? <MakerPromoCard mode={makerMode} /> : null}

          <section className="mt-4 border-t border-border pt-3 lg:mt-8 lg:pt-6" aria-labelledby="info-heading">
            <h2 id="info-heading" className="mw-ui-heading text-[15px] text-fg">
              <button
                type="button"
                aria-expanded={infoOpen}
                aria-controls="info-body"
                onClick={() => setInfoOpen((open) => !open)}
                className="-my-2 flex min-h-11 w-full items-center justify-between gap-3 text-left"
              >
                <span>More wallpaper information</span>
                <ChevronDown
                  className={cn("size-4 shrink-0 text-subtle transition-transform", infoOpen && "rotate-180")}
                  aria-hidden="true"
                />
              </button>
            </h2>
            <div id="info-body" className={infoOpen ? "block" : "hidden"}>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              {info.map((item) => (
                <div key={item.label} className="min-w-0">
                  <dt className="text-xs text-subtle">{item.label}</dt>
                  <dd className="mt-0.5 truncate text-sm text-fg">{item.value}</dd>
                </div>
              ))}
            </dl>

            {wallpaper.tags.length > 0 ? (
              <div className="mt-5">
                <h3 className="mw-ui-heading text-xs font-medium text-subtle">Tags</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {wallpaper.tags.map((tag: string) => (
                    <li key={tag}>
                      {/* Public search, not the client-only Explore filter
                          that robots.txt blocks. Results are noindex. */}
                      <a
                        href={`/wallpapers?q=${encodeURIComponent(tag)}`}
                        rel="nofollow"
                        className="inline-flex min-h-9 items-center rounded-full bg-elevated px-3 text-xs text-muted hover:text-fg"
                      >
                        {tag}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {design ? null : (
            <button
              type="button"
              className="mt-4 inline-flex min-h-11 items-center gap-2 text-xs text-subtle hover:text-fg"
              onClick={() => {
                if (!user) {
                  void navigate({ to: "/login", search: { next: wallpaperPath(wallpaper.slug || wallpaper.id) } });
                  return;
                }
                setReportOpen((open) => !open);
              }}
            >
              <Flag className="size-4" />
              {t.wallpaper.report}
            </button>
            )}

            {reportOpen ? (
              <div className="mt-2 rounded-[16px] bg-elevated p-4">
                <p className="text-sm font-medium text-fg">{t.report.title}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {Object.entries(t.report.reasons).map(([key, label]) => (
                    <Button
                      key={key}
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        try {
                          await submitReport({
                            data: {
                              wallpaperId: wallpaper.id,
                              reason: key as
                                | "copyright"
                                | "offensive"
                                | "spam"
                                | "duplicate"
                                | "misleading"
                                | "other",
                            },
                          });
                          setReportOpen(false);
                          showActionToast(t.report.thanks);
                        } catch {
                          showActionToast("Couldn’t send that. Please try again.");
                        }
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
            </div>
          </section>
        </div>
      </div>

      {locked ? null : <CompleteTheLook wallpaper={wallpaper} pfps={look?.pfps ?? []} banners={look?.banners ?? []} />}

      {design && design.more.items.length + (design.more.inserts?.length ?? 0) > 0 ? (
        <BrowseSection
          id="more-title"
          title={design.more.title}
          subtitle={design.more.subtitle}
          items={design.more.items}
          inserts={design.more.inserts}
          link={design.more.link}
        />
      ) : null}

      {sections.similar.length > 0 ? (
        <BrowseSection
          id="similar-title"
          title="Similar wallpapers"
          subtitle="Matched by tags and category"
          items={sections.similar}
          eager={2}
        />
      ) : null}

      {sections.moreInCategory.length > 0 ? (
        <BrowseSection
          id="category-title"
          title={`More ${wallpaper.categoryName} wallpapers`}
          subtitle="Trending in this category"
          items={sections.moreInCategory}
          link={{ href: exploreCategoryHref, label: "See all" }}
        />
      ) : null}

      {sections.related.length > 0 ? (
        <BrowseSection
          id="related-title"
          title="Related wallpapers"
          subtitle={
            relatedCategories.length > 0
              ? `From related collections: ${relatedCategories.map((category) => category.name).join(", ")}`
              : "From related collections"
          }
          items={sections.related}
        >
          {relatedCategories.length > 0 ? (
            <ul className="mb-4 flex flex-wrap gap-2">
              {relatedCategories.map((category) => (
                <li key={category.slug}>
                  <SoftLink
                    href={categoryPath(category.slug)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-elevated px-4 text-sm text-fg hover:bg-surface"
                  >
                    {category.name}
                    <ArrowRight className="size-3.5 text-muted" aria-hidden="true" />
                  </SoftLink>
                </li>
              ))}
            </ul>
          ) : null}
        </BrowseSection>
      ) : null}

      <KeepBrowsing className="px-4 lg:px-6" />

      {/* Plain links instead of the full SiteFooter: it is a script of its own,
          and this page's first picture should not wait behind another file. */}
      <footer className="mx-4 mt-10 flex flex-wrap items-center gap-x-5 border-t border-border pt-4 text-sm text-muted lg:mx-6">
        {[
          { href: "/", label: brand.name },
          // This collection's public pages: the category links higher up open the
          // app's Explore, which search engines are told to skip.
          ...(wallpaper.categorySlug
            ? [
                { href: categoryPath(wallpaper.categorySlug), label: `${wallpaper.categoryName} wallpapers` },
                { href: `/browse/${wallpaper.categorySlug}`, label: `${wallpaper.categoryName} A to Z` },
              ]
            : []),
          { href: "/browse", label: "Browse A to Z" },
          { href: "/about", label: "About" },
          { href: "/faq", label: "FAQ" },
          { href: "/contact", label: "Contact" },
        ].map((link) => (
          <a key={link.href} href={link.href} className="inline-flex min-h-11 items-center transition-colors hover:text-fg">
            {link.label}
          </a>
        ))}
      </footer>

      {locked ? design!.bar : (
      <div className="mw-glass mw-glass-nav fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 lg:hidden">
        <div className="mx-auto flex max-w-md items-center gap-2">
          {design && !design.member ? null : (
            <SaveToBoardButton
              wallpaperId={wallpaper.id}
              category={wallpaper.categoryName}
              loginNext={`/wallpaper/${wallpaper.slug || wallpaper.id}`}
              className="size-12 shrink-0"
            />
          )}
          <a
            href={brand.support.kofi}
            target="_blank"
            rel="noreferrer"
            aria-label="Support MrWallpaper on Ko-fi"
            title="Support on Ko-fi"
            className="mw-support-button group relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-full text-fg transition-[transform,background-color,border-color,box-shadow] duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]"
          >
            <Coffee className="mw-support-cup relative z-10 size-5" />
          </a>
          <div className="flex min-w-0 flex-1 items-center">
            <Button
              className={`mw-download-cta h-12 min-w-0 flex-1 ${allSizes.length > 1 ? "rounded-l-full rounded-r-none pr-3" : "rounded-full"}`}
              onClick={() => startDownload(screenFit ?? originalSize)}
            >
              <Download className="mw-dl-arrow size-4 shrink-0" />
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span>Download</span>
                <span className="truncate text-[11px] font-normal opacity-70">
                  {screenFit
                    ? "Fits your screen"
                    : wallpaper.fileSizeBytes > 0
                      ? `${quality} · ${formatBytes(wallpaper.fileSizeBytes)}`
                      : quality}
                </span>
              </span>
            </Button>
            {allSizes.length > 1 ? (
              <Button
                aria-label="Choose a download size"
                className="h-12 shrink-0 rounded-l-none rounded-r-full border-l border-bg/20 px-3.5"
                onClick={() => setPickerOpen(true)}
              >
                <SlidersHorizontal className="size-4" />
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      )}

      <DownloadSizePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        sizes={allSizes}
        fileSizeBytes={wallpaper.fileSizeBytes}
        onPick={startDownload}
      />

      <DownloadSheet
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        wallpaperId={wallpaper.id}
        deviceType={wallpaper.deviceType}
        size={downloadSize}
        previewedScreen={mode}
        counted={!design}
      />
    </div>
  );
}

/** Desktop arrow beside the preview, linking to the neighbouring wallpaper. */
function NeighborArrow({
  card,
  direction,
  categoryName,
}: {
  card: WallpaperCard | null;
  direction: "previous" | "next";
  categoryName: string;
}) {
  if (!card) return null;
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  const label = `${direction === "previous" ? "Previous" : "Next"} in ${categoryName}: ${card.title}`;
  return (
    <Link
      to="/wallpaper/$id"
      params={{ id: card.slug || card.id }}
      replace
      preload="intent"
      aria-label={label}
      title={`${label} (${direction === "previous" ? "←" : "→"})`}
      className={cn(
        "mw-glass-button absolute top-1/2 z-10 hidden size-12 -translate-y-1/2 place-items-center rounded-full text-fg transition-transform hover:scale-105 lg:grid",
        direction === "previous" ? "left-0" : "right-0",
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </Link>
  );
}

function BrowseSection({
  id,
  title,
  subtitle,
  items,
  eager,
  inserts,
  link,
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  items: WallpaperCard[];
  eager?: number;
  inserts?: GridInsert[];
  link?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <section className="mt-6 px-4 lg:mt-14 lg:px-6" aria-labelledby={id}>
      <div className="mb-4 flex items-end justify-between gap-3 border-t border-border pt-6 lg:pt-8">
        <div className="min-w-0">
          <h2 id={id} className="font-display text-xl text-fg lg:text-2xl">{title}</h2>
          <p className="mt-0.5 truncate text-xs text-subtle">{subtitle}</p>
        </div>
        {link ? (
          <SoftLink href={link.href} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm text-muted hover:text-fg">
            {link.label}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </SoftLink>
        ) : null}
      </div>
      {children}
      <WallpaperGrid items={items} eager={eager} inserts={inserts} />
    </section>
  );
}
