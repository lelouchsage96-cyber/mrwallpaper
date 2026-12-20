import type { CSSProperties } from "react";
import { LazyImage } from "@/components/lazy";
import { SoftLink } from "@/components/soft-link";
import { bannerPath } from "@/lib/seo";
import type { WallpaperCard } from "@/lib/types";
import { cardSource, highQualityPreview } from "@/lib/wallpaper-card-media";

/** The card's shape on phones: the banner's own, kept between 1.5:1 and 3:1. */
function bannerRatio(width: number, height: number): string {
  if (!(width > 0 && height > 0)) return "2 / 1";
  const ratio = Math.min(3, Math.max(1.5, width / height));
  return ratio.toFixed(3);
}

/** Wide cards for TikTok banners: one column on phones, up to three on desktop. */
export function BannerGrid({ items, eager = 0 }: { items: WallpaperCard[]; eager?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {items.map((banner, index) => {
        const source = cardSource(banner);
        const sharp = highQualityPreview(banner, source, 1280);
        return (
          <SoftLink
            key={banner.id}
            href={bannerPath(banner.slug || banner.id)}
            className="mw-press group block overflow-hidden rounded-[18px] bg-elevated ring-1 ring-border/70 transition-[transform,box-shadow] duration-200 lg:hover:-translate-y-0.5 lg:hover:ring-fg/20"
          >
            {/* Banners vary from about 1.5:1 to 3:1; show each one whole rather than cropped.
                Phones show one per row at its own shape, so there are no black bars;
                wider screens line cards up at 2:1. */}
            <div
              className="aspect-(--banner-ratio) overflow-hidden bg-black/40 sm:aspect-[2/1]"
              style={{ "--banner-ratio": bannerRatio(banner.width, banner.height) } as CSSProperties}
            >
              <LazyImage
                src={sharp || source}
                fallback={banner.thumbnailUrl}
                alt={banner.altText || `${banner.title} TikTok banner`}
                width={banner.width}
                height={banner.height}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                priority={index < eager}
                className="size-full object-contain transition-transform duration-300 ease-out lg:group-hover:scale-[1.02]"
              />
            </div>
            <div className="flex min-h-11 items-center justify-between gap-3 px-3.5 py-2">
              <p className="truncate text-sm font-medium text-fg">{banner.title}</p>
              <p className="shrink-0 text-xs text-subtle">{banner.categoryName}</p>
            </div>
          </SoftLink>
        );
      })}
    </div>
  );
}

export function BannerGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-[18px] bg-elevated">
          <div className="aspect-[2/1] animate-pulse bg-surface/60" />
          <div className="h-12" />
        </div>
      ))}
    </div>
  );
}
