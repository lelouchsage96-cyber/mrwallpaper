import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { resizedImageUrl } from "@/lib/image-resize";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { useEffect, useState } from "react";
import { readRecentlyViewed } from "@/lib/recently-viewed";
import type { HomePayload, WallpaperCard } from "@/lib/types";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  ArrowRight,
  Clock,
  Flame,
  Bookmark,
  Search,
  Shuffle,
  ShoppingBag,
  Smartphone,
  Star,
  Tablet,
  type LucideIcon,
} from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { BottomNav } from "@/components/bottom-nav";
import { WallpaperGrid, WallpaperRow } from "@/components/wallpaper-grid";
import { WallpaperCard as WallpaperTile } from "@/components/wallpaper-card";
import { LazyImage } from "@/components/lazy";
import { CatalogSearchBox } from "@/components/catalog-search-box";
import { rememberSearch } from "@/lib/recent-searches";
import { MwLockup } from "@/components/mw-mark";
import { HolidayBanner, HolidayShelf } from "@/components/holiday";
import { ColourRow } from "@/components/colour-row";
import { brand, HOME_PATH } from "@/lib/brand";
import { categoryPreview } from "@/lib/media";
import { catalogHref } from "@/lib/catalog-sort";
import { cardSource, fallBackToThumbnail, gridImage, highQualityPreview, sharpThumb } from "@/lib/wallpaper-card-media";
import { trackEvent } from "@/lib/analytics";
import {
  compactCount,
  pickFeatured,
  pickRandom,
  POPULAR_SEARCHES,
  rankPopularCategories,
} from "@/lib/home-discovery";
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
  itemListJsonLd,
  organizationJsonLd,
  pageHead,
  wallpaperPath,
  websiteJsonLd,
} from "@/lib/seo";
import { getHomeFeed } from "@/lib/server/api";

function isLegacyOriginal(url: string): boolean {
  try {
    return /\/originals\//i.test(new URL(url, "https://mrwallpaper.org").pathname);
  } catch {
    return false;
  }
}

function displayImage(url: string | null | undefined, width = 480, quality = 75): string {
  if (!url) return "";
  if (isLegacyOriginal(url)) {
    return resizedImageUrl(url, width, quality);
  }
  return url;
}

export const Route = createFileRoute("/")({
  loader: () => getHomeFeed(),
  // Public SEO documents are rendered as guests and can be shared at the edge.
  // Signed-in personalization is fetched separately after hydration.
  headers: () => publicDocumentHeaders(),
  staleTime: 30_000,
  head: ({ loaderData }) =>
    pageHead({
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      path: "/",
      jsonLd: [
        websiteJsonLd(),
        organizationJsonLd(),
        itemListJsonLd({
          name: "Trending wallpapers",
          path: "/",
          items: (loaderData?.trending ?? []).slice(0, 12).map((w) => ({
            name: w.title,
            path: wallpaperPath(w.slug || w.id),
          })),
        }),
      ],
    }),
  component: HomePage,
});

function HomePage() {
  const data: HomePayload = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  // Returning visitors: what they opened last time, straight from this browser.
  // Read after mount so the cached, shared HTML stays the same for everyone.
  const [recent, setRecent] = useState<WallpaperCard[]>([]);
  useEffect(() => {
    setRecent(readRecentlyViewed().slice(0, 8));
  }, []);
  // The CDN serves a guest HTML shell. Revalidate on login to restore the
  // account's recent wallpapers, recommendations and notification counts.
  useEffect(() => {
    if (!isPending && user?.id) void router.invalidate();
  }, [router, isPending, user?.id]);
  const trending = (data.trending ?? []).slice(0, 16);
  const fresh = (data.fresh ?? []).slice(0, 16);
  const tablet = (data.tablet ?? []).slice(0, 6);
  const categories = data.categories ?? [];
  const popularCategories = rankPopularCategories(categories, data.categoryStats ?? [], 6);

  // Featured: Wallpaper of the Day as the spotlight, then editors' choice
  // (set in Ops), topped up with the most-loved wallpapers.
  const spotlight = data.wotd ?? null;
  const featured = pickFeatured(
    data.editors ?? [],
    data.loved ?? [],
    8,
    new Set(spotlight ? [spotlight.id] : []),
  );
  const featuredFromEditors = featured.editorIds.size > 0;

  const heroCandidates = [
    fresh[0],
    trending.find((wallpaper) => wallpaper.categorySlug === "bible-verse"),
    trending.find((wallpaper) => wallpaper.categorySlug === "aesthetic"),
    trending[0],
    fresh[1],
  ].filter((wallpaper): wallpaper is NonNullable<typeof wallpaper> => Boolean(wallpaper));
  // Every wallpaper appears once on the page: Featured claims its picks first,
  // then the hero, then Trending, then Recently added.
  const shown = new Set<string>([...(spotlight ? [spotlight.id] : []), ...featured.items.map((w) => w.id)]);
  const heroWallpapers = heroCandidates
    .filter((wallpaper, index, items) => items.findIndex((item) => item.id === wallpaper.id) === index)
    .filter((wallpaper) => !shown.has(wallpaper.id))
    .slice(0, 3);
  for (const wallpaper of heroWallpapers) shown.add(wallpaper.id);
  const takeUnseen = (items: WallpaperCard[], count: number) => {
    const out: WallpaperCard[] = [];
    for (const item of items) {
      if (out.length >= count) break;
      if (shown.has(item.id)) continue;
      shown.add(item.id);
      out.push(item);
    }
    return out;
  };
  // Two full desktop rows (12 at 6 columns); on phones these swipe sideways.
  const trendingRow = takeUnseen(trending, 12);
  const freshRow = takeUnseen(fresh, 12);
  const tabletRow = takeUnseen(tablet, 6);

  // "Surprise me" draws from everything the page loaded. The server-rendered
  // link points at the top trending wallpaper; the click picks at random.
  const surprisePool = [
    ...(spotlight ? [spotlight] : []),
    ...featured.items,
    ...trending,
    ...fresh,
    ...(data.loved ?? []),
  ];
  const surpriseFallback = trending[0] ?? surprisePool[0];

  return (
    <>
    <main className="relative isolate mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:pb-20 lg:pt-8">
      <div className="mw-aurora" aria-hidden="true" />
      <header className="flex items-center justify-between gap-3">
        <a href="/" aria-label={`${brand.name} home`} className="flex min-h-11 items-center">
          <MwLockup wordClassName="h-7 max-[359px]:h-5" />
        </a>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Phones: the "TikTok banners" chip below the hero already links here. */}
          <a
            href="/banners"
            className="hidden h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface sm:grid"
          >
            Banners
          </a>
          {/* Icon only on phones, where the row has no room for another word. */}
          <a
            href={brand.shop.fourthwall}
            target="_blank"
            rel="noreferrer"
            aria-label="Shop cases & merch (opens in a new tab)"
            onClick={() => trackEvent("shop_click", { source: "header" })}
            className="grid h-11 min-w-11 grid-flow-col place-items-center gap-1.5 rounded-full bg-elevated px-3 text-sm text-fg transition-colors hover:bg-surface sm:px-4"
          >
            <ShoppingBag className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Shop</span>
          </a>
          {/* On phones the bottom bar already has PFPs and Saved. */}
          <a
            href="/pfps"
            className="hidden h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface sm:grid"
          >
            PFPs
          </a>
          <a
            href="/app/boards"
            aria-label="Saved boards"
            className="hidden size-11 place-items-center rounded-full bg-elevated text-fg transition-colors hover:bg-surface sm:grid"
          >
            <Bookmark className="size-4" aria-hidden="true" />
          </a>
          {/* /app is the home screen: saved boards, sign-in, settings and the full app.
              Phones reach it from the bottom bar's Home tab, so the button is hidden there. */}
          <a
            href={HOME_PATH}
            className="mw-chrome-btn hidden h-11 place-items-center rounded-full px-4 text-sm font-medium sm:grid"
          >
            Open app
          </a>
        </div>
      </header>

      <HolidayBanner show={Boolean(data.holiday)} className="mt-5" />

      <section className="mt-6 grid gap-6 sm:mt-8 sm:gap-8 lg:mt-10 lg:grid-cols-2 lg:items-center lg:gap-10">
        {/* min-w-0: a grid item won't shrink below its content's minimum width, and the
            search box made this column wider than a phone screen. */}
        <div className="min-w-0 max-w-3xl">
          <p className="mw-sparkle text-xs font-medium tracking-[0.2em] text-subtle uppercase">{brand.tagline}</p>
          <h1 className="mt-3 font-display text-4xl text-fg sm:text-6xl">HD & <span className="mw-chrome-text">4K</span> wallpapers for every screen</h1>
          {/* Phones: skip the paragraph so wallpapers reach the first screen. It stays
              in the meta description and is shown from the sm breakpoint up. */}
          <p className="mt-4 hidden max-w-2xl text-base leading-relaxed text-muted sm:block sm:text-lg">{HOME_DESCRIPTION}</p>

          {/* Plain GET form: works before JavaScript loads and lands on the ranked search.
              Once hydrated it suggests terms, collections and wallpapers as you type. */}
          <form
            action="/wallpapers"
            method="get"
            role="search"
            className="mt-6 max-w-xl"
            onSubmit={(event) => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get("q") ?? "").trim();
              if (value) rememberSearch(value);
              void navigate({ to: "/wallpapers", search: value ? { q: value } : {} });
            }}
          >
            <CatalogSearchBox
              placeholder="Search anime, cars, quotes…"
              onSearch={(value) => void navigate({ to: "/wallpapers", search: { q: value } })}
              onCategory={(slug) => void navigate({ to: "/wallpapers/$slug", params: { slug } })}
              onWallpaper={(slug) => void navigate({ to: "/wallpaper/$id", params: { id: slug } })}
            />
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <a
              href="/wallpapers"
              className="mw-chrome-btn inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-medium"
            >
              Browse all wallpapers
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>
        </div>

        {heroWallpapers.length > 0 ? (
          <div className="mx-auto grid w-full max-w-lg grid-cols-3 items-center gap-2" aria-label="Highlights">
            {heroWallpapers.map((wallpaper, index) => (
              <a
                key={wallpaper.id}
                href={wallpaperPath(wallpaper.slug || wallpaper.id)}
                className={`group relative overflow-hidden rounded-xl bg-elevated ring-1 ring-border ${
                  index === 0 ? "mt-6 sm:mt-10" : index === 2 ? "mt-3 sm:mt-6" : ""
                }`}
              >
                <div className="aspect-[9/16] overflow-hidden">
                  {/* The middle one sits highest and is the largest picture on
                      screen, so it is the one to fetch first. */}
                  <LazyImage
                    src={gridImage(wallpaper).src}
                    fallback={wallpaper.thumbnailUrl}
                    alt={wallpaper.altText || wallpaper.title}
                    width={wallpaper.width}
                    height={wallpaper.height}
                    priority={index === Math.min(1, heroWallpapers.length - 1)}
                    className="wallpaper-img size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                  />
                </div>
              </a>
            ))}
          </div>
        ) : null}
      </section>

      {categories.length > 0 ? (
        <nav aria-label="All wallpaper collections" className="-mx-4 mt-8 overflow-x-auto pb-2 pl-4 pr-12 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:overflow-visible lg:px-0 lg:[mask-image:none]">
          {/* Below lg the chips scroll sideways: the right edge fades out to show there is
              more, and the extra right padding lets the last chip scroll clear of the fade. */}
          <div className="flex w-max gap-2 lg:w-auto lg:flex-wrap">
            <a
              href="/banners"
              className="mw-chrome-btn inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium"
            >
              TikTok banners
              <span className="rounded-full bg-brand-ink/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">New</span>
            </a>
            {categories.map((category) => (
              <a
                key={category.id}
                href={`/wallpapers/${category.slug}`}
                className="grid h-11 shrink-0 place-items-center rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface"
              >
                {category.name}
              </a>
            ))}
            <a href="/wallpapers/android" className="grid h-11 shrink-0 place-items-center rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface">
              Android
            </a>
            <a href="/wallpapers/ipad" className="grid h-11 shrink-0 place-items-center rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface">
              iPad
            </a>
          </div>
        </nav>
      ) : null}

      <ColourRow className="mt-5" hrefFor={(colour) => `/wallpapers?q=${encodeURIComponent(colour.query)}`} />

      <HolidayShelf cards={data.holiday} className="mt-10" />

      {recent.length > 0 ? (
        <section className="mt-12" aria-labelledby="continue-browsing-title">
          <div className="mb-4">
            <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">Welcome back</p>
            <h2 id="continue-browsing-title" className="mt-1 font-display text-3xl text-fg">Continue browsing</h2>
          </div>
          <WallpaperGrid items={recent} />
        </section>
      ) : null}

      {spotlight || featured.items.length > 0 ? (
        <section className="mt-12" aria-labelledby="featured-title">
          <SectionHeading
            id="featured-title"
            eyebrow={featuredFromEditors ? "Hand-picked by our editors" : "Most loved by the community"}
            title="Featured wallpapers"
            href={catalogHref("/wallpapers", { sort: "popular" })}
            linkLabel="Most popular"
            nofollow
          />
          <div className="grid gap-2.5 lg:grid-cols-3">
            {spotlight ? <SpotlightCard wallpaper={spotlight} /> : null}
            {featured.items.length > 0 ? (
              <div
                className={`grid grid-cols-2 gap-2.5 sm:grid-cols-4 ${spotlight ? "lg:col-span-2" : "lg:col-span-3 lg:grid-cols-8"}`}
              >
                {featured.items.map((wallpaper, index) => (
                  <WallpaperTile
                    key={wallpaper.id}
                    wallpaper={wallpaper}
                    featureLabel={index === 0 && featuredFromEditors ? "Editors' pick" : undefined}
                    className={index >= 4 ? "hidden sm:block" : undefined}
                  />
                ))}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {trendingRow.length > 0 ? (
        <section className="mt-14" aria-labelledby="trending-now-title">
          <SectionHeading
            id="trending-now-title"
            eyebrow="Most downloaded this month"
            title="Trending now"
            icon={Flame}
            href="/wallpapers"
            linkLabel="See all"
          />
          <WallpaperRow items={trendingRow} rows={2} label="Trending wallpapers" />
        </section>
      ) : null}

      {popularCategories.length > 0 ? (
        <section className="mt-14" aria-labelledby="popular-categories-title">
          <SectionHeading
            id="popular-categories-title"
            eyebrow="Where people are downloading"
            title="Popular categories"
            href="/wallpapers"
            linkLabel="All categories"
          />
          <ol className="grid grid-cols-2 gap-2 lg:grid-cols-3">
            {popularCategories.map(({ category, wallpaperCount }) => {
              const cover = displayImage(category.coverUrl || categoryPreview(category.slug), 1080, 85);
              return (
                <li key={category.id}>
                  <a
                    href={`/wallpapers/${category.slug}`}
                    className="group relative block overflow-hidden rounded-lg bg-elevated ring-1 ring-border"
                  >
                    <div className="aspect-[4/3] overflow-hidden sm:aspect-video">
                      <img
                        src={sharpThumb(cover)}
                        onError={(event) => fallBackToThumbnail(event.currentTarget, cover)}
                        alt={`${category.name} wallpaper collection`}
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-bg via-transparent to-transparent" aria-hidden="true" />
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-3 sm:p-4">
                      <div className="min-w-0">
                        <span className="sr-only">{category.description}</span>
                        <h3 className="truncate font-display text-lg text-on-photo sm:text-2xl">{category.name}</h3>
                        {wallpaperCount > 0 ? (
                          <p className="mt-0.5 text-xs text-on-photo-muted">{compactCount(wallpaperCount)} wallpapers</p>
                        ) : null}
                      </div>
                      <span className="hidden size-9 shrink-0 place-items-center rounded-full sm:grid bg-bg/70 text-on-photo backdrop-blur-sm transition-transform group-hover:translate-x-0.5">
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </span>
                    </div>
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {freshRow.length > 0 ? (
        <section className="mt-14" aria-labelledby="recently-added-title">
          <SectionHeading
            id="recently-added-title"
            eyebrow="Fresh drops"
            title="Recently added"
            icon={Clock}
            href={catalogHref("/wallpapers", { sort: "latest" })}
            linkLabel="See all"
            nofollow
          />
          <WallpaperRow items={freshRow} rows={2} label="Recently added wallpapers" />
        </section>
      ) : null}

      <section className="mt-14" aria-labelledby="more-ways-title">
        <SectionHeading id="more-ways-title" eyebrow="Keep exploring" title="More ways to discover" />
        <div className="grid gap-2.5 sm:grid-cols-2">
          <DiscoverPanel title="By device" icon={Smartphone}>
            <div className="grid grid-cols-2 gap-2">
              <DiscoverLink href="/wallpapers/iphone" icon={Smartphone} label="iPhone" />
              <DiscoverLink href="/wallpapers/android" icon={Smartphone} label="Android" />
              <DiscoverLink href="/wallpapers/ipad" icon={Tablet} label="iPad" />
              <DiscoverLink href="/wallpapers/tablet" icon={Tablet} label="Tablet" />
            </div>
          </DiscoverPanel>

          <DiscoverPanel title="Popular searches" icon={Search}>
            <ul className="flex flex-wrap gap-2">
              {POPULAR_SEARCHES.map((term) => (
                <li key={term}>
                  <a
                    href={`/wallpapers?q=${encodeURIComponent(term)}`}
                    rel="nofollow"
                    className="inline-flex h-11 items-center rounded-full bg-surface px-3.5 text-sm text-fg transition-colors hover:bg-bg"
                  >
                    {term}
                  </a>
                </li>
              ))}
              {surpriseFallback ? (
                <li>
                  <SurpriseLink pool={surprisePool} fallback={surpriseFallback} />
                </li>
              ) : null}
            </ul>
          </DiscoverPanel>

        </div>
      </section>

      {tabletRow.length > 0 ? (
        <section className="mt-14" aria-labelledby="tablet-title">
          <SectionHeading
            id="tablet-title"
            eyebrow="Wider screens"
            title="For iPad & tablets"
            icon={Tablet}
            href="/wallpapers/ipad"
            linkLabel="See all"
          />
          <WallpaperRow items={tabletRow} label="iPad and tablet wallpapers" />
        </section>
      ) : null}

      <section className="mt-14 max-w-2xl" aria-labelledby="about-site-title">
        <h2 id="about-site-title" className="font-display text-3xl text-fg">About {brand.spacedName}</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
          {brand.spacedName} is a free wallpaper site for phones and tablets. Browse HD and 4K wallpapers, PFPs and
          TikTok banners, all free to download.{" "}
          <a href="/about" className="font-medium text-fg underline underline-offset-4">More about us</a>
        </p>
      </section>

      <SiteFooter />
    </main>
    <BottomNav />
    </>
  );
}

function SectionHeading({
  id,
  eyebrow,
  title,
  icon: Icon,
  href,
  linkLabel,
  nofollow,
}: {
  id: string;
  eyebrow: string;
  title: string;
  icon?: LucideIcon;
  href?: string;
  linkLabel?: string;
  /** Sorted catalogue views are noindex; don't pass link equity to them. */
  nofollow?: boolean;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="mw-sparkle text-xs font-medium tracking-[0.18em] text-muted uppercase">{eyebrow}</p>
        <h2 id={id} className="mt-1 flex items-center gap-2 font-display text-3xl text-fg">
          {Icon ? <Icon className="size-5 shrink-0 text-muted" aria-hidden="true" /> : null}
          {title}
        </h2>
      </div>
      {href && linkLabel ? (
        <a
          href={href}
          rel={nofollow ? "nofollow" : undefined}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm text-muted transition-colors hover:text-fg"
        >
          {linkLabel}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}

/** Wallpaper of the Day: one large card that leads the Featured section. */
function SpotlightCard({ wallpaper }: { wallpaper: WallpaperCard }) {
  const source = cardSource(wallpaper);
  const sharp = highQualityPreview(wallpaper, source, 1080);
  return (
    <a
      href={wallpaperPath(wallpaper.slug || wallpaper.id)}
      className="group relative block overflow-hidden rounded-[16px] bg-elevated ring-1 ring-border/70"
    >
      <div className="aspect-[4/5] overflow-hidden sm:aspect-[16/9] lg:aspect-auto lg:h-full">
        <LazyImage
          src={sharp ?? source}
          fallback={source}
          alt={wallpaper.altText || wallpaper.title}
          width={wallpaper.width}
          height={wallpaper.height}
          sizes="(min-width: 1024px) 420px, 100vw"
          className="wallpaper-img size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
        />
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" aria-hidden="true" />
      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-black shadow-sm">
        <Star className="size-3 shrink-0" fill="currentColor" strokeWidth={1.7} aria-hidden="true" />
        Wallpaper of the Day
      </span>
      <div className="absolute inset-x-0 bottom-0 p-4">
        <p className="text-xs text-white/70">
          {wallpaper.categoryName}
          {wallpaper.downloadCount > 0 ? ` · ${compactCount(wallpaper.downloadCount)} downloads` : ""}
        </p>
        <h3 className="mt-1 line-clamp-2 font-display text-2xl text-white">{wallpaper.title}</h3>
        <span className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-black transition-opacity group-hover:opacity-90">
          View & download
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </span>
      </div>
    </a>
  );
}

function DiscoverPanel({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="rounded-[16px] bg-elevated p-4 ring-1 ring-border/70">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-medium text-fg">
        <Icon className="size-4 text-muted" aria-hidden="true" />
        {title}
      </h3>
      {children}
    </div>
  );
}

function DiscoverLink({
  href,
  icon: Icon,
  label,
  nofollow,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  nofollow?: boolean;
}) {
  return (
    <a
      href={href}
      rel={nofollow ? "nofollow" : undefined}
      className="flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 text-sm text-fg transition-colors hover:bg-bg"
    >
      <Icon className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </a>
  );
}

/**
 * Works without JavaScript (opens the top trending wallpaper); once hydrated,
 * each click opens a random wallpaper from what the homepage loaded.
 */
function SurpriseLink({ pool, fallback }: { pool: WallpaperCard[]; fallback: WallpaperCard }) {
  return (
    <a
      href={wallpaperPath(fallback.slug || fallback.id)}
      rel="nofollow"
      onClick={(event) => {
        const pick = pickRandom(pool);
        if (!pick || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        window.location.assign(wallpaperPath(pick.slug || pick.id));
      }}
      className="inline-flex h-11 items-center gap-2 rounded-full bg-fg px-3.5 text-sm font-medium text-bg transition-opacity hover:opacity-90"
    >
      <Shuffle className="size-4 shrink-0" aria-hidden="true" />
      Surprise me
    </a>
  );
}
