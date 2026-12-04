import { LazyImage } from "@/components/lazy";
import { SoftLink } from "@/components/soft-link";
import { bannerPath } from "@/lib/seo";
import type { WallpaperCard } from "@/lib/types";
import { cardSource, highQualityPreview } from "@/lib/wallpaper-card-media";

/** Wide cards for TikTok banners: one column on phones, up to three on desktop. */
export function BannerGrid({ items, eager = 0 }: { items: WallpaperCard[]; eager?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((banner, index) => {
        const source = cardSource(banner);
        const sharp = highQualityPreview(banner, source, 1280);
        return (
          <SoftLink
            key={banner.id}
            href={bannerPath(banner.slug || banner.id)}
            className="group block overflow-hidden rounded-[18px] bg-elevated ring-1 ring-border/70 transition-[transform,box-shadow] duration-200 lg:hover:-translate-y-0.5 lg:hover:ring-fg/20"
          >
            {/* Banners vary from about 1.5:1 to 3:1; show each one whole rather than cropped. */}
            <div className="aspect-[2/1] overflow-hidden bg-black/40">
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
            <div className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5">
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
