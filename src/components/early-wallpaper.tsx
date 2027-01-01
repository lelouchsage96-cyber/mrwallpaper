import { Clock3, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { HomeButton } from "@/components/item-nav";
import { LocalDay, LockBadge, MarkedPicture } from "@/components/pro-tile";
import { SoftLink } from "@/components/soft-link";
import { WallpaperGrid } from "@/components/wallpaper-grid";
import { HOME_PATH } from "@/lib/brand";
import { designedFor, type DeviceType } from "@/lib/device";
import { qualityLabel } from "@/lib/download-sizes";
import { getExploreCategoryUrl } from "@/lib/explore-links";
import type { EarlyPage } from "@/lib/pro/catalog";
import { breadcrumbJsonLd, categoryPath, pageHead, wallpaperMeta } from "@/lib/seo";
import type { WallpaperCard } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The same title and description the page keeps once the wallpaper opens, so Google only has to learn it once. */
export function earlyHead(page: EarlyPage) {
  const meta = wallpaperMeta({
    title: page.title,
    categoryName: page.category.name,
    deviceType: page.device as DeviceType,
    description: page.about,
    seoTitle: page.seoTitle,
    primaryKeyword: page.keyword,
  });
  return pageHead({
    ...meta,
    path: page.path,
    image: page.marked ?? undefined,
    imageAlt: page.alt,
    jsonLd: [
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: page.category.name, path: categoryPath(page.category.slug) },
        { name: page.title, path: page.path },
      ]),
    ],
  });
}

/** A wallpaper's own page during the days that only members have it. */
export function EarlyWallpaper({ page, related }: { page: EarlyPage; related: WallpaperCard[] }) {
  const category = getExploreCategoryUrl(page.category.slug);
  return (
    <div className="mx-auto max-w-6xl pb-10 pt-[calc(env(safe-area-inset-top)+0.75rem)] lg:pt-6">
      <div className="px-4 lg:px-6">
        <div className="lg:hidden">
          <HomeButton />
        </div>
        <div className="hidden lg:block">
          <Breadcrumbs items={[{ name: "Home", href: HOME_PATH }, { name: page.category.name, href: category }, { name: page.title }]} />
        </div>
      </div>

      <div className="mt-4 px-4 lg:mt-8 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)] lg:items-start lg:gap-12 lg:px-6 xl:gap-20">
        <div
          className={cn(
            "relative mx-auto overflow-hidden rounded-[28px] bg-elevated ring-1 ring-white/15",
            page.width > page.height ? "w-full max-w-xl" : "w-[62%] max-w-[300px] lg:max-w-[340px]",
          )}
          style={{ aspectRatio: `${page.width} / ${page.height}` }}
        >
          <MarkedPicture item={{ ...page, title: page.alt || page.title }} eager />
          <LockBadge className="absolute right-3 top-3" />
        </div>

        <div className="pt-6 lg:pt-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-[#cdb9ff] px-3 py-1 text-xs font-semibold text-[#2e1065]">
            <Clock3 className="size-3.5" aria-hidden="true" />
            Early access
          </p>
          <h1 className="mt-3 font-display text-3xl text-fg lg:text-4xl">{page.title}</h1>
          {page.about ? <p className="mt-2.5 max-w-[60ch] text-pretty text-[15px] leading-relaxed text-fg/80 lg:text-base">{page.about}</p> : null}
          <p className="mt-3 text-[13px] text-muted">
            <SoftLink href={category} className="underline-offset-2 hover:text-fg hover:underline">
              {page.category.name}
            </SoftLink>
            {" · "}
            {designedFor(page.device as DeviceType)} · {qualityLabel(page.width, page.height)}
          </p>

          <div className="mt-6 rounded-[20px] bg-elevated p-5 ring-1 ring-brand/40">
            {page.opening ? (
              <p className="text-[15px] leading-relaxed text-fg">It’s opening to everyone right now. Refresh this page in a minute to download it.</p>
            ) : (
              <>
                <p className="text-lg font-medium text-fg">
                  Free for everyone on <LocalDay at={page.opensAt!} weekday="long" month="long" day="numeric" />
                </p>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Pro members have it now, with every pack and unlimited downloads. It’s {page.price}.
                </p>
                <SoftLink
                  href={`/pro?design=${page.id}`}
                  rel="nofollow"
                  className="mw-chrome-btn mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] px-6 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] sm:w-fit"
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  Get it today with Pro
                </SoftLink>
              </>
            )}
          </div>
        </div>
      </div>

      {related.length > 0 ? (
        <section className="mt-10 px-4 lg:mt-14 lg:px-6" aria-labelledby="free-now">
          <div className="mb-4 border-t border-border pt-6 lg:pt-8">
            <h2 id="free-now" className="font-display text-xl text-fg lg:text-2xl">Free to download now</h2>
            <p className="mt-0.5 text-xs text-subtle">More {page.category.name.toLowerCase()} wallpapers</p>
          </div>
          <WallpaperGrid items={related} />
        </section>
      ) : null}
    </div>
  );
}
