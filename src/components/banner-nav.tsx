import { useEffect, useRef } from "react";
import { SoftLink } from "@/components/soft-link";
import { CATALOG_SORTS, catalogHref, type CatalogSort } from "@/lib/catalog-sort";
import { bannerCategoryPath } from "@/lib/seo";
import { cn } from "@/lib/utils";

/**
 * Theme chips and the Trending / Latest / Popular switch for banner pages.
 * Switching theme keeps the sort and the search; switching sort keeps both.
 */
export function BannerNav({
  categories,
  activeSlug,
  sort,
  q,
}: {
  categories: { id: string; slug: string; name: string }[];
  activeSlug?: string;
  sort: CatalogSort;
  q?: string;
}) {
  const strip = useRef<HTMLElement>(null);
  const base = activeSlug ? bannerCategoryPath(activeSlug) : "/banners";

  // On phones the chips scroll sideways: bring the active theme into view.
  useEffect(() => {
    const active = strip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const row = strip.current;
    if (!active || !row || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
  }, [activeSlug]);

  const chip = "grid h-11 shrink-0 place-items-center rounded-full px-4 text-sm transition-colors lg:h-9";
  return (
    <div className="mt-4 space-y-3 sm:mt-6 sm:space-y-4">
      {categories.length > 0 ? (
        <nav
          ref={strip}
          aria-label="Banner themes"
          className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0 sm:[mask-image:none]"
        >
          <SoftLink
            href={catalogHref("/banners", { sort, q })}
            aria-current={!activeSlug ? "page" : undefined}
            className={cn(chip, !activeSlug ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface")}
          >
            All
          </SoftLink>
          {categories.map((c) => (
            <SoftLink
              key={c.id}
              href={catalogHref(bannerCategoryPath(c.slug), { sort, q })}
              aria-current={c.slug === activeSlug ? "page" : undefined}
              className={cn(chip, c.slug === activeSlug ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface")}
            >
              {c.name}
            </SoftLink>
          ))}
        </nav>
      ) : null}
      <nav aria-label="Sort banners" className="flex items-center gap-1 rounded-full bg-elevated p-1 sm:inline-flex">
        {CATALOG_SORTS.map((option) => (
          <SoftLink
            key={option.id}
            href={catalogHref(base, { sort: option.id, q })}
            rel={option.id === "trending" ? undefined : "nofollow"}
            aria-current={option.id === sort ? "page" : undefined}
            title={option.hint}
            className={cn(
              "grid h-10 flex-1 place-items-center rounded-full px-4 text-sm transition-colors sm:flex-none lg:h-8",
              option.id === sort ? "bg-fg text-bg" : "text-muted hover:text-fg",
            )}
          >
            {option.label}
          </SoftLink>
        ))}
      </nav>
    </div>
  );
}
