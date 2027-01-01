import { ChevronRight, CircleUserRound, Image as ImageIcon, PanelTop, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LazyImage } from "@/components/lazy";
import { proInserts, teased } from "@/components/pro-tile";
import { SoftLink } from "@/components/soft-link";
import { WallpaperGrid, WallpaperGridSkeleton } from "@/components/wallpaper-grid";
import { getPhoneShelves, searchWallpapers } from "@/lib/server/api";
import type { ProTeasers } from "@/lib/pro/catalog";
import { mixCards, useShelf } from "@/lib/pro/use-my-pro";
import { bannerPath, pfpPath, wallpaperPath } from "@/lib/seo";
import type { MatchingSet, PhoneShelves, WallpaperCard as Card } from "@/lib/types";
import { cardSource, fallBackToThumbnail, gridImage } from "@/lib/wallpaper-card-media";
import { cn } from "@/lib/utils";

const hideScrollbar = "[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/* ------------------------------------------------------------------ */
/* Shortcut row                                                        */
/* ------------------------------------------------------------------ */

const SHORTCUTS = [
  { href: "/wallpapers", label: "Wallpapers", icon: ImageIcon },
  { href: "/pfps", label: "PFPs", icon: CircleUserRound },
  { href: "/banners", label: "Banners", icon: PanelTop },
  { href: "/create?from=home-shortcut", label: "Make your own", icon: Sparkles },
] as const;

/** Round shortcuts under the header on phones, one tap to each part of the site. */
export function ShortcutRow() {
  return (
    <nav aria-label="Shortcuts" className="-mx-4 mb-6 lg:hidden">
      <ul className={cn("flex justify-between gap-1 overflow-x-auto px-3", hideScrollbar)}>
        {SHORTCUTS.map(({ href, label, icon: Icon }) => (
          <li key={href} className="min-w-[4.25rem] flex-1">
            <SoftLink
              href={href}
              className="group flex flex-col items-center gap-1.5 rounded-2xl py-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="mw-glass-button grid size-12 place-items-center rounded-full text-fg transition-transform duration-150 ease-out group-active:scale-90">
                <Icon className="size-5" strokeWidth={1.75} />
              </span>
              <span className="text-[11px] font-medium leading-tight text-muted group-hover:text-fg">{label}</span>
            </SoftLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Filter chips                                                        */
/* ------------------------------------------------------------------ */

type ChipId = "for-you" | "new" | "trending" | "dark" | "anime" | "aesthetic";

const CHIPS: Array<{ id: ChipId; label: string; category?: string }> = [
  { id: "for-you", label: "For you" },
  { id: "new", label: "New" },
  { id: "trending", label: "Trending" },
  { id: "dark", label: "Dark", category: "dark" },
  { id: "anime", label: "Anime", category: "anime" },
  { id: "aesthetic", label: "Aesthetic", category: "aesthetic" },
];

// Category results stay for the visit, so going back to a chip is instant,
// and the chip you picked is still picked when you come back to the home.
const chipCache = new Map<string, Card[]>();
let lastChip: ChipId = "for-you";

/**
 * Chips above the first grid. "For you", "New" and "Trending" switch between
 * lists the home already has; the category chips load that category in place.
 */
export function FilterChipGrid({
  forYou,
  fresh,
  trending,
  feature,
  newTags,
  onTop = true,
  pro,
}: {
  forYou: Card[];
  fresh: Card[];
  trending: Card[];
  feature?: { id: string; label: string };
  newTags: Map<string, string>;
  /** False when another row of pictures comes first on the screen. */
  onTop?: boolean;
  /** Pro designs to mix in, when Pro is open. */
  pro?: ProTeasers | null;
}) {
  const [active, setActiveState] = useState<ChipId>(() => lastChip);
  const setActive = (next: ChipId) => {
    lastChip = next;
    setActiveState(next);
  };
  const [loaded, setLoaded] = useState<Card[] | null>(() => {
    const slug = CHIPS.find((c) => c.id === lastChip)?.category;
    return slug ? chipCache.get(slug) ?? null : null;
  });
  const [failed, setFailed] = useState(false);
  const chip = CHIPS.find((c) => c.id === active)!;

  useEffect(() => {
    const slug = chip.category;
    if (!slug) return;
    const cached = chipCache.get(slug);
    if (cached) {
      setLoaded(cached);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setLoaded(null);
    setFailed(false);
    void searchWallpapers({ data: { categorySlug: slug, sort: "trending", device: "phone" } })
      .then((result) => {
        if (cancelled) return;
        const items = result.items.slice(0, 12);
        chipCache.set(slug, items);
        setLoaded(items);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [chip.category]);

  const showsFreshByDefault = forYou.length === 0;
  let items: Card[] = [];
  let featureForGrid: { id: string; label: string } | undefined;
  if (active === "for-you") {
    items = showsFreshByDefault ? fresh : forYou;
    featureForGrid = showsFreshByDefault ? feature : undefined;
  } else if (active === "new") {
    items = fresh;
    featureForGrid = feature;
  } else if (active === "trending") {
    items = trending.slice(0, 12);
  } else {
    items = loaded ?? [];
  }

  // One locked design and the week's free one take two places of the first list,
  // so the grid keeps its whole rows.
  // A member finds the clear ones right there, as wallpapers like any other.
  const shelf = useShelf();
  const inserts = active === "for-you" && !shelf.member ? proInserts(pro, { locked: [2], free: 5 }) : [];
  if (shelf.member) {
    const tall = { device: "phone", shape: "portrait" } as const;
    if (active === "for-you") items = mixCards(items, shelf.find(tall, teased(pro, [0, "free"])).slice(0, 2), { places: [2, 6] }).slice(0, 12);
    else if (active === "new") items = mixCards(items, shelf.find(tall), { places: [1], every: 1 }).slice(0, 12);
    else if (chip.category && loaded) items = mixCards(items, shelf.find({ ...tall, category: chip.category }).slice(0, 4), { places: [1, 4, 7, 10], rest: true }).slice(0, 12);
  }

  const showsOnlyNew = active === "new" || (active === "for-you" && showsFreshByDefault);

  const seeAll = chip.category
    ? `/wallpapers/${chip.category}`
    : active === "trending"
      ? "/app/trending"
      : active === "new"
        ? "/app/explore?sort=latest"
        : null;

  return (
    <section aria-label="Browse wallpapers">
      <div className="-mx-4 mb-3 flex items-center gap-2 lg:mx-0">
        <div role="tablist" aria-label="Filter wallpapers" className={cn("flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 lg:px-0", hideScrollbar)}>
          {CHIPS.map((c) => {
            const selected = c.id === active;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActive(c.id)}
                className={cn(
                  "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-95",
                  selected ? "bg-fg text-bg" : "mw-glass-button text-muted hover:text-fg",
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>
      {failed ? (
        <div className="grid place-items-center rounded-2xl bg-elevated px-4 py-10 text-center">
          <p className="text-sm text-muted">Those wallpapers didn't load.</p>
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setActive("for-you");
            }}
            className="mt-3 h-10 rounded-full bg-fg px-4 text-sm font-medium text-bg"
          >
            Show For you
          </button>
        </div>
      ) : chip.category && loaded === null ? (
        <WallpaperGridSkeleton />
      ) : (
        <WallpaperGrid
          items={inserts.length > 0 ? items.slice(0, 12 - inserts.length) : items}
          inserts={inserts}
          eager={onTop && active === "for-you" ? 2 : 0}
          mobileLimit={8 - inserts.length}
          feature={featureForGrid}
          // A grid of only new wallpapers would say "New" on every tile.
          tags={showsOnlyNew ? undefined : newTags}
        />
      )}
      {seeAll ? (
        <SoftLink href={seeAll} className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-fg">
          See all {chip.label.toLowerCase()} wallpapers
          <ChevronRight className="size-4" />
        </SoftLink>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Shelves and matching sets                                            */
/* ------------------------------------------------------------------ */

let shelvesPromise: Promise<PhoneShelves> | null = null;
let shelvesReady: PhoneShelves | null = null;
function loadShelves(): Promise<PhoneShelves> {
  if (!shelvesPromise) {
    shelvesPromise = getPhoneShelves().then((next) => {
      shelvesReady = next;
      return next;
    }).catch((error) => {
      shelvesPromise = null;
      throw error;
    });
  }
  return shelvesPromise;
}

/** Loads the shelves only when the visitor scrolls near them, so the top of the home stays fast. */
function useShelvesWhenNear() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [data, setData] = useState<PhoneShelves | null>(() => shelvesReady);
  useEffect(() => {
    const el = ref.current;
    if (!el || shelvesReady) return;
    let cancelled = false;
    const start = () => {
      void loadShelves()
        .then((next) => {
          if (!cancelled) setData(next);
        })
        .catch(() => undefined);
    };
    // Start when the visitor nears the shelves, or once the page has gone
    // quiet, whichever comes first, so they are usually ready on arrival.
    let started = false;
    const begin = () => {
      if (started) return;
      started = true;
      start();
    };
    const idle = window.setTimeout(begin, 2500);
    if (typeof IntersectionObserver === "undefined") {
      begin();
      return () => {
        cancelled = true;
        window.clearTimeout(idle);
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          begin();
        }
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      window.clearTimeout(idle);
      observer.disconnect();
    };
  }, []);
  return { ref, data };
}

export function HomeShelves() {
  const { ref, data } = useShelvesWhenNear();
  return (
    <div ref={ref} className="space-y-11 lg:space-y-14">
      {data === null ? (
        <ShelvesSkeleton />
      ) : (
        <>
          {data.sets.length > 0 ? <MatchingSets sets={data.sets} /> : null}
          <Shelf title="Anime PFPs" moreHref="/pfps/anime" items={data.animePfps} kind="pfp" />
          <Shelf title="Dark banners" moreHref="/banners/dark" items={data.darkBanners} kind="banner" />
          <Shelf title="Aesthetic PFPs" moreHref="/pfps/aesthetic" items={data.aestheticPfps} kind="pfp" />
        </>
      )}
    </div>
  );
}

/** Holds the shelves' space while they load, so nothing jumps as they arrive. */
function ShelvesSkeleton() {
  return (
    <div aria-hidden className="space-y-11 lg:space-y-14">
      <div>
        <div className="mb-3 h-11 w-40 animate-pulse rounded-lg bg-elevated" />
        <div className="-mx-4 flex gap-3 overflow-hidden px-4 lg:mx-0 lg:px-0">
          {[0, 1].map((i) => (
            <div key={i} className="h-[14.5rem] w-[19rem] shrink-0 animate-pulse rounded-[20px] bg-elevated" />
          ))}
        </div>
      </div>
      <div>
        <div className="mb-3 h-11 w-32 animate-pulse rounded-lg bg-elevated" />
        <div className="-mx-4 flex gap-3 overflow-hidden px-4 lg:mx-0 lg:px-0">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="aspect-square w-28 shrink-0 animate-pulse rounded-[20px] bg-elevated sm:w-32" />
          ))}
        </div>
      </div>
    </div>
  );
}

function ShelfHeader({ title, subtitle, moreHref }: { title: string; subtitle?: string; moreHref?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-display text-xl text-fg md:text-2xl">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
      </div>
      {moreHref ? (
        <SoftLink href={moreHref} aria-label={`See all ${title.toLowerCase()}`} className="inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-medium text-muted hover:text-fg">
          See all
          <ChevronRight className="size-4" />
        </SoftLink>
      ) : null}
    </div>
  );
}

function KindTag({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-bg/75 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-fg backdrop-blur-sm">
      {children}
    </span>
  );
}

function Shelf({ title, moreHref, items, kind }: { title: string; moreHref: string; items: Card[]; kind: "pfp" | "banner" }) {
  if (items.length === 0) return null;
  return (
    <section>
      <ShelfHeader title={title} moreHref={moreHref} />
      <ul className={cn("-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 lg:mx-0 lg:px-0", hideScrollbar)}>
        {items.map((card) => (
          <li key={card.id} className={cn("shrink-0 snap-start", kind === "pfp" ? "w-28 sm:w-32" : "w-64 sm:w-72")}>
            <SoftLink
              href={kind === "pfp" ? pfpPath(card.slug || card.id) : bannerPath(card.slug || card.id)}
              className="group block"
              title={card.title}
            >
              <div
                className={cn(
                  "relative overflow-hidden bg-elevated ring-1 ring-border/70 transition-transform duration-150 ease-out group-active:scale-[0.97]",
                  kind === "pfp" ? "aspect-square rounded-[20px]" : "aspect-[27/16] rounded-[16px]",
                )}
              >
                <LazyImage
                  src={kind === "pfp" ? cardSource(card) : gridImage(card).src}
                  fallback={card.thumbnailUrl}
                  alt={card.altText || card.title}
                  width={card.width}
                  height={card.height}
                  sizes={kind === "pfp" ? "128px" : "288px"}
                  className="size-full object-cover"
                />
                <KindTag>{kind === "pfp" ? "PFP" : "Banner"}</KindTag>
              </div>
              <p className="mt-1.5 line-clamp-1 text-xs text-muted group-hover:text-fg">{card.title}</p>
            </SoftLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MatchingSets({ sets }: { sets: MatchingSet[] }) {
  return (
    <section>
      <ShelfHeader title="Matching sets" subtitle="A wallpaper, PFP and banner that go together" />
      <ul className={cn("-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0 xl:grid-cols-4", hideScrollbar)}>
        {sets.map((set) => (
          <li key={set.wallpaper.id} className="w-[19rem] shrink-0 snap-start lg:w-auto">
            <div className="mw-glass flex gap-2.5 rounded-[20px] p-2.5">
              <SoftLink
                href={wallpaperPath(set.wallpaper.slug || set.wallpaper.id)}
                className="group relative block w-[42%] shrink-0 overflow-hidden rounded-[14px] bg-elevated"
                title={set.wallpaper.title}
              >
                <div className="aspect-[9/16]">
                  <img
                    src={gridImage(set.wallpaper).src}
                    onError={(event) => fallBackToThumbnail(event.currentTarget, set.wallpaper.thumbnailUrl)}
                    alt={set.wallpaper.altText || set.wallpaper.title}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover transition-transform duration-200 group-active:scale-[0.97]"
                  />
                </div>
                <KindTag>Wallpaper</KindTag>
              </SoftLink>
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                <SoftLink
                  href={pfpPath(set.pfp.slug || set.pfp.id)}
                  className="group flex items-center gap-2"
                  title={set.pfp.title}
                >
                  <span className="block size-16 shrink-0 overflow-hidden rounded-full bg-elevated ring-1 ring-border">
                    <img
                      src={cardSource(set.pfp)}
                      onError={(event) => fallBackToThumbnail(event.currentTarget, set.pfp.thumbnailUrl)}
                      alt={set.pfp.altText || set.pfp.title}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                  </span>
                  <span className="text-[11px] font-semibold tracking-wide text-muted group-hover:text-fg">PFP</span>
                </SoftLink>
                <SoftLink
                  href={bannerPath(set.banner.slug || set.banner.id)}
                  className="group block"
                  title={set.banner.title}
                >
                  <span className="relative block aspect-[27/16] overflow-hidden rounded-[12px] bg-elevated ring-1 ring-border">
                    <img
                      src={cardSource(set.banner)}
                      onError={(event) => fallBackToThumbnail(event.currentTarget, set.banner.thumbnailUrl)}
                      alt={set.banner.altText || set.banner.title}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                  </span>
                  <span className="mt-1 block text-[11px] font-semibold tracking-wide text-muted group-hover:text-fg">Banner</span>
                </SoftLink>
                <p className="line-clamp-2 text-xs leading-snug text-fg">{set.wallpaper.title}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "New" labels for the newest few wallpapers, so they stand out in any grid. */
export function useNewTags(fresh: Card[], count = 8): Map<string, string> {
  return useMemo(() => new Map(fresh.slice(0, count).map((card) => [card.id, "New"] as const)), [fresh, count]);
}
