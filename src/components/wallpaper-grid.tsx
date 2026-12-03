import { WallpaperCard, WallpaperCardSkeleton } from "@/components/wallpaper-card";
import type { WallpaperCard as Card } from "@/lib/types";
import { cn } from "@/lib/utils";

const GRID_CLASSES = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-6";

export function WallpaperGrid({
  items,
  onFavorite,
  eager = 0,
  feature,
  features,
  mobileLimit,
}: {
  items: Card[];
  onFavorite?: (id: string, next: boolean) => void;
  eager?: number;
  feature?: { id: string; label: string };
  features?: Array<{ id: string; label: string }>;
  mobileLimit?: number;
}) {
  const featureLabels = new Map<string, string>((features ?? []).map((item) => [item.id, item.label] as const));
  if (feature) featureLabels.set(feature.id, feature.label);

  return (
    <div className={GRID_CLASSES}>
      {items.map((w, i) => (
        <WallpaperCard
          key={w.id}
          wallpaper={w}
          onFavorite={onFavorite}
          priority={i < eager}
          featureLabel={featureLabels.get(w.id)}
          className={mobileLimit !== undefined && i >= mobileLimit ? "hidden lg:block" : undefined}
        />
      ))}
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
export function WallpaperRow({ items, rows = 1, label }: { items: Card[]; rows?: number; label: string }) {
  const lgSlots = rows * 5;
  const xlSlots = rows * 6;
  let used = 0;
  return (
    <div
      role="list"
      aria-label={label}
      className={cn(
        "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto overscroll-x-contain px-4 pb-1",
        "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "lg:mx-0 lg:grid lg:snap-none lg:grid-cols-5 lg:overflow-visible lg:px-0 lg:pb-0 xl:grid-cols-6",
      )}
    >
      {items.map((w) => {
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
            <WallpaperCard wallpaper={w} className={landscape ? "col-span-1" : undefined} />
          </div>
        );
      })}
    </div>
  );
}
