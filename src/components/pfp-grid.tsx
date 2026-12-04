import { Link } from "@tanstack/react-router";
import { FavoriteButton } from "@/components/favorite-button";
import type { ReactNode } from "react";
import { InfiniteSentinel, LazyImage } from "@/components/lazy";
import { cardSource, highQualityPreview } from "@/lib/wallpaper-card-media";
import { pfpAlt } from "@/lib/seo";
import type { WallpaperCard } from "@/lib/types";

const GRID_CLASSES = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-5";

export function PfpGrid({
  items,
  eager = 0,
  onFavorite,
}: {
  items: WallpaperCard[];
  eager?: number;
  onFavorite?: (id: string, next: boolean) => void;
}) {
  return (
    <div className={GRID_CLASSES}>
      {items.map((pfp, index) => {
        const source = cardSource(pfp);
        const sharpPreview = highQualityPreview(pfp, source, 1080);
        const srcSet = sharpPreview ? `${source} 480w, ${sharpPreview} 1080w` : undefined;
        const alt = pfpAlt({
          title: pfp.title,
          categoryName: pfp.categoryName,
          altText: pfp.altText,
        });

        return (
          <article
            key={pfp.id}
            className="group relative overflow-hidden rounded-[18px] bg-elevated ring-1 ring-border/70 transition-[transform,box-shadow] duration-200 lg:hover:-translate-y-0.5 lg:hover:shadow-[0_14px_32px_rgba(0,0,0,0.18)] lg:hover:ring-fg/20"
          >
            <Link to="/pfp/$id" params={{ id: pfp.slug || pfp.id }} className="block">
              <div className="relative aspect-square overflow-hidden">
                <LazyImage
                  src={source}
                  srcSet={srcSet}
                  fallback={pfp.thumbnailUrl}
                  alt={alt}
                  width={pfp.width}
                  height={pfp.height}
                  sizes="(min-width: 1280px) 250px, (min-width: 1024px) 24vw, (min-width: 640px) 33vw, 50vw"
                  priority={index < eager}
                  className="size-full object-cover transition-transform duration-300 ease-out lg:group-hover:scale-[1.025]"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-black/75 via-black/20 to-transparent px-3 pb-3 pt-10 opacity-0 transition-opacity lg:block lg:group-hover:opacity-100">
                  <p className="line-clamp-2 text-sm font-medium leading-snug text-white">{pfp.title}</p>
                  <p className="mt-1 truncate text-xs text-white/70">{pfp.categoryName}</p>
                </div>
              </div>
            </Link>
            <FavoriteButton
              wallpaperId={pfp.id}
              isFavorite={pfp.isFavorite}
              loginNext={`/pfp/${pfp.slug || pfp.id}`}
              onChange={(next) => onFavorite?.(pfp.id, next)}
              className="absolute right-1.5 top-1.5 size-10 bg-bg/70 lg:opacity-70 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
            />
          </article>
        );
      })}
    </div>
  );
}

export function PfpGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className={GRID_CLASSES}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="aspect-square animate-pulse rounded-[18px] bg-elevated" />
      ))}
    </div>
  );
}

/**
 * End of a paged grid: loads the next page as it scrolls into view, shows
 * placeholders while it does, and offers a retry if a page fails. The "More"
 * link points at the next page URL, so the list still works without
 * JavaScript and crawlers can follow it.
 */
export function PagedResultsFooter({
  list,
  nextHref,
  skeleton = <PfpGridSkeleton count={4} />,
}: {
  list: { hasMore: boolean; loading: boolean; failed: boolean; loadMore: () => void; retry: () => void };
  nextHref: string;
  skeleton?: ReactNode;
}) {
  if (list.failed) {
    return (
      <div className="mt-6 flex flex-col items-center gap-3 text-center" role="status">
        <p className="text-sm text-muted">Couldn’t load more right now.</p>
        <button
          type="button"
          onClick={list.retry}
          className="inline-flex h-10 items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg ring-1 ring-border hover:bg-surface"
        >
          Try again
        </button>
      </div>
    );
  }
  if (!list.hasMore) return null;
  return (
    <>
      <InfiniteSentinel disabled={list.loading} onLoad={list.loadMore} />
      {list.loading ? (
        <div className="mt-3" aria-hidden="true">
          {skeleton}
        </div>
      ) : (
        <div className="mt-6 flex justify-center">
          <a
            href={nextHref}
            onClick={(event) => {
              event.preventDefault();
              list.loadMore();
            }}
            className="inline-flex h-10 items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg ring-1 ring-border hover:bg-surface"
          >
            Show more
          </a>
        </div>
      )}
    </>
  );
}
