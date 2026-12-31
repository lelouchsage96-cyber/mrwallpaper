import { Fragment, useEffect, useState } from "react";
import type { GridInsert } from "@/components/pro-tile";
import { WallpaperCard, WallpaperCardSkeleton } from "@/components/wallpaper-card";
import type { WallpaperCard as Card } from "@/lib/types";
import { cn } from "@/lib/utils";

const GRID_CLASSES = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-6";

export function WallpaperGrid({
  items,
  eager = 0,
  feature,
  features,
  mobileLimit,
  tags,
  inserts,
}: {
  items: Card[];
  eager?: number;
  feature?: { id: string; label: string };
  features?: Array<{ id: string; label: string }>;
  mobileLimit?: number;
  /** Corner labels by wallpaper id, such as "New". */
  tags?: Map<string, string>;
  /** Other tiles between the wallpapers, each before the wallpaper at its place. */
  inserts?: GridInsert[];
}) {
  const featureLabels = new Map<string, string>((features ?? []).map((item) => [item.id, item.label] as const));
  if (feature) featureLabels.set(feature.id, feature.label);

  return (
    <div className={GRID_CLASSES}>
      {items.map((w, i) => (
        <Fragment key={w.id}>
          {inserts?.map((insert) => (insert.at === i ? <Fragment key={insert.id}>{insert.node}</Fragment> : null))}
          <WallpaperCard
            wallpaper={w}
            priority={i < eager}
            featureLabel={featureLabels.get(w.id)}
            tag={tags?.get(w.id)}
            className={mobileLimit !== undefined && i >= mobileLimit ? "hidden lg:block" : undefined}
          />
        </Fragment>
      ))}
      {inserts?.map((insert) => (insert.at === items.length ? <Fragment key={insert.id}>{insert.node}</Fragment> : null))}
    </div>
  );
}

export type TabletShape = "landscape" | "portrait";

const LANDSCAPE_GRID = "grid grid-cols-1 gap-2.5 min-[440px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";
const SQUARE_GRID = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

/** Square enough to sit in the square grid (iPad wallpapers are 1:1). */
function isSquarish(w: Card): boolean {
  return w.height > 0 && w.width / w.height >= 0.9;
}

/**
 * Tablet wallpapers come in three shapes. Mixing them in one grid leaves
 * ragged rows, so each shape gets its own block of same-size tiles:
 * landscape on its own tab, and squares then portraits on the other.
 */
export function TabletShapeGrid({ items, shape, eager = 0 }: { items: Card[]; shape: TabletShape; eager?: number }) {
  if (shape === "landscape") {
    return (
      <div className={LANDSCAPE_GRID}>
        {items.map((w, i) => (
          <WallpaperCard key={w.id} wallpaper={w} priority={i < eager} aspectClass="aspect-video" />
        ))}
      </div>
    );
  }
  const squares = items.filter(isSquarish);
  const portraits = items.filter((w) => !isSquarish(w));
  // Headings only matter when both blocks are on the page.
  const labelled = squares.length > 0 && portraits.length > 0;
  return (
    <div className="space-y-6">
      {squares.length > 0 ? (
        <section aria-label="Square wallpapers">
          {labelled ? <p className="mb-2.5 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Square · fits either way up</p> : null}
          <div className={SQUARE_GRID}>
            {squares.map((w, i) => (
              <WallpaperCard key={w.id} wallpaper={w} priority={i < eager} aspectClass="aspect-square" />
            ))}
          </div>
        </section>
      ) : null}
      {portraits.length > 0 ? (
        <section aria-label="Portrait wallpapers">
          {labelled ? <p className="mb-2.5 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Portrait</p> : null}
          <div className={SQUARE_GRID}>
            {portraits.map((w) => (
              <WallpaperCard key={w.id} wallpaper={w} aspectClass="aspect-[3/4]" />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function WallpaperGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className={cn(GRID_CLASSES)}>
      {Array.from({ length: count }, (_, i) => (
        <WallpaperCardSkeleton key={i} />
      ))}
    </div>
  );
}

/**
 * A homepage strip. Below desktop width it is one row you swipe sideways, so
 * a section costs half a screen instead of several; on desktop it is a grid
 * cut to whole rows (5 columns at lg, 6 at xl) so no row is left half empty.
 */
export function WallpaperRow({
  items,
  rows = 1,
  label,
  eager = 0,
}: {
  items: Card[];
  rows?: number;
  label: string;
  /** Set on the first row of a page: this many pictures load at once, and the
   * ones you have to swipe to wait, so they don't slow the visible ones down. */
  eager?: number;
}) {
  const [showAll, setShowAll] = useState(eager === 0);
  useEffect(() => {
    if (showAll) return;
    const show = () => setShowAll(true);
    // From lg up the row is a grid with every picture on screen.
    if (document.readyState === "complete" || window.matchMedia("(min-width: 1024px)").matches) {
      show();
      return;
    }
    window.addEventListener("load", show, { once: true });
    return () => window.removeEventListener("load", show);
  }, [showAll]);
  const lgSlots = rows * 5;
  const xlSlots = rows * 6;
  let used = 0;
  return (
    <div
      role="list"
      aria-label={label}
      onScroll={showAll ? undefined : () => setShowAll(true)}
      className={cn(
        "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto overscroll-x-contain px-4 pb-1",
        "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "lg:mx-0 lg:grid lg:snap-none lg:grid-cols-5 lg:overflow-visible lg:px-0 lg:pb-0 xl:grid-cols-6",
      )}
    >
      {items.map((w, i) => {
        const landscape = w.width > w.height;
        const start = used;
        used += landscape ? 2 : 1;
        const end = used;
        return (
          <div
            key={w.id}
            role="listitem"
            className={cn(
              "shrink-0 snap-start lg:w-auto",
              landscape ? "w-[78%] sm:w-[52%] lg:col-span-2" : "w-[40%] sm:w-[26%]",
              end > xlSlots ? "lg:hidden" : end > lgSlots ? "lg:hidden xl:block" : undefined,
              start >= xlSlots && "lg:hidden",
            )}
          >
            {showAll || i < eager ? (
              <WallpaperCard wallpaper={w} priority={i < eager} className={landscape ? "col-span-1" : undefined} />
            ) : (
              <WallpaperCardSkeleton landscape={landscape} />
            )}
          </div>
        );
      })}
    </div>
  );
}
