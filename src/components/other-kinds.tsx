import { BannerGrid } from "@/components/banner-grid";
import { PfpGrid } from "@/components/pfp-grid";
import { SoftLink } from "@/components/soft-link";
import { type KindQuery, kindQueryHref } from "@/lib/search-kind";
import type { WallpaperCard } from "@/lib/types";

/** Banners or PFPs shown inside a wallpaper search, with a link to the full list. */
export function KindResults({
  query,
  items,
  limit,
  eager = 0,
}: {
  query: KindQuery;
  items: WallpaperCard[];
  limit?: number;
  eager?: number;
}) {
  if (items.length === 0) return null;
  const banner = query.kind === "banner";
  const name = banner ? "TikTok banners" : "PFPs";
  const shown = limit ? items.slice(0, limit) : items;
  const href = kindQueryHref(query);
  return (
    <section aria-label={name}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate font-display text-2xl text-fg">
          {name}
          {query.rest ? <> for “{query.rest}”</> : null}
        </h2>
        <SoftLink href={href} className="inline-flex min-h-10 shrink-0 items-center text-sm text-muted hover:text-fg">
          See all
        </SoftLink>
      </div>
      {banner ? <BannerGrid items={shown} eager={eager} /> : <PfpGrid items={shown} eager={eager} />}
      {limit ? null : (
        <div className="mt-6 flex justify-center">
          <SoftLink
            href={href}
            className="inline-flex h-10 items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg ring-1 ring-border hover:bg-surface"
          >
            {banner ? "See all banners" : "See all PFPs"}
          </SoftLink>
        </div>
      )}
    </section>
  );
}
