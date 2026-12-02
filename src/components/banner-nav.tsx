import { CATALOG_SORTS, type CatalogSort } from "@/lib/catalog-sort";
import { bannerCategoryPath } from "@/lib/seo";
import { cn } from "@/lib/utils";

/** Theme chips and the Trending / Latest / Popular switch for banner pages. */
export function BannerNav({
  categories,
  activeSlug,
  sort,
  sortHref,
}: {
  categories: { id: string; slug: string; name: string }[];
  activeSlug?: string;
  sort: CatalogSort;
  sortHref: (sort: CatalogSort) => string;
}) {
  const chip = "grid h-11 shrink-0 place-items-center rounded-full px-4 text-sm transition-colors lg:h-9";
  return (
    <div className="mt-6 space-y-4">
      {categories.length > 0 ? (
        <nav
          aria-label="Banner themes"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0"
        >
          <a href="/banners" className={cn(chip, !activeSlug ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface")}>
            All
          </a>
          {categories.map((c) => (
            <a
              key={c.id}
              href={bannerCategoryPath(c.slug)}
              aria-current={c.slug === activeSlug ? "page" : undefined}
              className={cn(chip, c.slug === activeSlug ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface")}
            >
              {c.name}
            </a>
          ))}
        </nav>
      ) : null}
      <nav aria-label="Sort banners" className="flex items-center gap-1 rounded-full bg-elevated p-1 sm:inline-flex">
        {CATALOG_SORTS.map((option) => (
          <a
            key={option.id}
            href={sortHref(option.id)}
            rel={option.id === "trending" ? undefined : "nofollow"}
            aria-current={option.id === sort ? "page" : undefined}
            className={cn(
              "grid h-10 flex-1 place-items-center rounded-full px-4 text-sm transition-colors sm:flex-none lg:h-8",
              option.id === sort ? "bg-fg text-bg" : "text-muted hover:text-fg",
            )}
          >
            {option.label}
          </a>
        ))}
      </nav>
    </div>
  );
}
