import { useEffect, useRef } from "react";
import type { Category } from "@/lib/types";
import { CATALOG_SORTS, type CatalogSort } from "@/lib/catalog-sort";
import { categoryPath } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { ColourRow } from "@/components/colour-row";

const SCROLL_ROW =
  "-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0";

const CHIP = "grid h-11 shrink-0 place-items-center rounded-full px-4 text-sm transition-colors lg:h-9 lg:px-3.5";

/**
 * Browsing controls shared by the public catalogue and category pages:
 * collection chips (a horizontal scroller on phones), the Trending / Latest /
 * Popular switch, and optional subject chips that open a search.
 * Plain links throughout, so every view works without JavaScript and is crawlable.
 */
export function CatalogNav({
  categories,
  activeSlug,
  sort,
  sortHref,
  tags = [],
  tagsLabel,
  colourCategory,
  className,
}: {
  categories: Category[];
  activeSlug?: string;
  sort: CatalogSort;
  sortHref: (sort: CatalogSort) => string;
  tags?: string[];
  tagsLabel?: string;
  /** Show the colour row; colour searches stay inside this collection. */
  colourCategory?: string;
  className?: string;
}) {
  const collectionsRef = useRef<HTMLElement>(null);
  // On phones the chips scroll sideways; bring the current collection into view
  // without moving the page vertically.
  useEffect(() => {
    const row = collectionsRef.current;
    const active = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !active || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = Math.max(0, active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2);
  }, [activeSlug]);
  return (
    <div className={cn("space-y-4", className)}>
      {categories.length > 0 ? (
        <nav ref={collectionsRef} aria-label="Wallpaper collections" className={SCROLL_ROW}>
          <a
            href="/wallpapers"
            aria-current={!activeSlug ? "page" : undefined}
            className={cn(CHIP, !activeSlug ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface")}
          >
            All
          </a>
          {categories.map((c) => {
            const active = c.slug === activeSlug;
            return (
              <a
                key={c.id}
                href={categoryPath(c.slug)}
                aria-current={active ? "page" : undefined}
                className={cn(CHIP, active ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface")}
              >
                {c.name}
              </a>
            );
          })}
        </nav>
      ) : null}

      {/* Desktop: sort switch and subject chips share one line, so the grid starts higher. */}
      <div className="space-y-4 lg:flex lg:items-center lg:gap-4 lg:space-y-0">
        <nav aria-label="Sort wallpapers" className="flex shrink-0 items-center gap-1 rounded-full bg-elevated p-1 sm:inline-flex">
          {CATALOG_SORTS.map((option) => {
            const active = option.id === sort;
            return (
              <a
                key={option.id}
                href={sortHref(option.id)}
                title={option.hint}
                aria-current={active ? "page" : undefined}
                rel={option.id === "trending" ? undefined : "nofollow"}
                className={cn(
                  "grid h-10 flex-1 place-items-center rounded-full px-4 text-sm transition-colors sm:flex-none lg:h-8",
                  active ? "bg-fg text-bg" : "text-muted hover:text-fg",
                )}
              >
                {option.label}
              </a>
            );
          })}
        </nav>

        {tags.length > 0 ? (
          <div className="min-w-0 lg:flex lg:flex-1 lg:items-center lg:gap-3">
            {tagsLabel ? (
              <p className="mb-2 shrink-0 text-xs font-medium tracking-[0.18em] text-subtle uppercase lg:mb-0">
                {tagsLabel}
              </p>
            ) : null}
            <div className={cn(SCROLL_ROW, "lg:min-w-0 lg:flex-nowrap lg:overflow-hidden lg:pb-0")}>
              {tags.map((tag) => (
                <a
                  key={tag}
                  href={`/wallpapers?q=${encodeURIComponent(tag)}`}
                  rel="nofollow"
                  className="grid h-10 shrink-0 place-items-center rounded-full border border-border px-3.5 text-sm text-muted transition-colors hover:text-fg lg:h-8"
                >
                  {tag}
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {colourCategory ? (
        <ColourRow
          label="By colour"
          hrefFor={(colour) => `/wallpapers?q=${encodeURIComponent(colour.query)}&category=${encodeURIComponent(colourCategory)}`}
        />
      ) : null}
    </div>
  );
}
