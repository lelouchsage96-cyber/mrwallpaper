import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { SaveToBoardButton } from "@/components/save-to-board";
import { LazyImage } from "@/components/lazy";
import { deviceBadge, isLandscape } from "@/lib/device";
import { gridImage } from "@/lib/wallpaper-card-media";
import { wallpaperAlt } from "@/lib/seo";
import type { WallpaperCard as Card } from "@/lib/types";
import { cn } from "@/lib/utils";

export function WallpaperCard({ wallpaper, priority, featureLabel, featureOnPhonesOnly, tag, className, aspectClass }: {
  wallpaper: Card;
  priority?: boolean;
  featureLabel?: string;
  /** Desktop keeps the ordinary corner badge instead of the feature label. */
  featureOnPhonesOnly?: boolean;
  /** A small corner label such as "New", shown when there is no feature label. */
  tag?: string;
  className?: string;
  /** Fixed tile shape for grids that hold one shape only (tablet browsing). */
  aspectClass?: string;
}) {
  const landscape = isLandscape(wallpaper.width, wallpaper.height);
  const badge = deviceBadge(wallpaper.deviceType);
  const alt = wallpaperAlt({ title: wallpaper.title, categoryName: wallpaper.categoryName, deviceType: wallpaper.deviceType, altText: wallpaper.altText });
  const previewRatio = aspectClass ?? (landscape ? "aspect-[16/10]" : wallpaper.deviceType === "tablet" ? "aspect-[3/4]" : "aspect-[9/16]");
  const image = gridImage(wallpaper, landscape ? 1440 : 1080);

  return (
    <article
      className={cn(
        "group relative self-start overflow-hidden rounded-[16px] bg-elevated ring-1 ring-border/70",
        "transition-[transform,box-shadow] duration-200 ease-out lg:hover:-translate-y-0.5 lg:hover:shadow-[0_16px_40px_-12px_rgb(139_92_246_/_0.45)] lg:hover:ring-brand/50",
        landscape && !aspectClass && "col-span-2",
        className,
      )}
    >
      <Link to="/wallpaper/$id" params={{ id: wallpaper.slug || wallpaper.id }} className="block">
        <div className={cn("relative overflow-hidden", previewRatio)}>
          <LazyImage
            src={image.src}
            srcSet={image.srcSet}
            fallback={wallpaper.thumbnailUrl}
            alt={alt}
            width={wallpaper.width}
            height={wallpaper.height}
            sizes={landscape
              ? "(min-width: 1280px) 410px, (min-width: 1024px) 38vw, (min-width: 640px) 66vw, 100vw"
              : "(min-width: 1280px) 200px, (min-width: 1024px) 18vw, (min-width: 640px) 33vw, 50vw"}
            priority={priority}
            className="wallpaper-img size-full object-cover transition-transform duration-300 ease-out lg:group-hover:scale-[1.025] group-active:scale-[0.99]"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3 pb-3 pt-12 opacity-0 transition-opacity duration-200 group-hover:opacity-100 lg:block">
            <p className="line-clamp-2 text-sm font-medium leading-snug text-white">{wallpaper.title}</p>
            {wallpaper.categoryName ? <p className="mt-1 truncate text-xs text-white/70">{wallpaper.categoryName}</p> : null}
          </div>
        </div>
      </Link>
      {featureLabel ? (
        <span className={cn("pointer-events-none absolute left-2 top-2 inline-flex max-w-[calc(100%-3.75rem)] items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-black shadow-sm sm:left-2.5 sm:top-2.5 sm:text-[11px]", featureOnPhonesOnly && "lg:hidden")}>
          <Star className="size-3 shrink-0" fill="currentColor" strokeWidth={1.7} />
          <span className="truncate">{featureLabel}</span>
        </span>
      ) : null}
      {featureLabel && !featureOnPhonesOnly ? null : tag ? (
        <span className={cn("pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white shadow-sm", featureLabel && "max-lg:hidden")}>{tag}</span>
      ) : badge ? (
        <span className={cn("pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-bg/70 px-2.5 py-1 text-[11px] font-medium tracking-wide text-fg backdrop-blur-sm", featureLabel && "max-lg:hidden")}>{badge}</span>
      ) : null}
      <SaveToBoardButton
        wallpaperId={wallpaper.id}
        loginNext={`/wallpaper/${wallpaper.slug || wallpaper.id}`}
        className="absolute right-1.5 top-1.5 size-10 lg:opacity-70 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
      />
    </article>
  );
}

export function WallpaperCardSkeleton({ className, landscape = false }: { className?: string; landscape?: boolean }) {
  return (
    <div className={cn("self-start overflow-hidden rounded-[16px] bg-elevated", landscape && "col-span-2", className)}>
      <div className={cn("animate-pulse bg-surface", landscape ? "aspect-[16/10]" : "aspect-[9/16]")} />
    </div>
  );
}
