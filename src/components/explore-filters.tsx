import { SlidersHorizontal, X } from "lucide-react";
import { useEffect } from "react";
import { COLOURS } from "@/lib/colours";
import { t } from "@/lib/i18n/en";
import { cn } from "@/lib/utils";

/**
 * The phone filter controls of Explore, shared with /wallpapers so a link, a
 * search and the Explore tab all look and work the same.
 */

const vibeChips = ["cute", "minimal", "calm", "faith", "discipline", "space"] as const;

// Same twelve colours as the catalogue and homepage.
const colorChips = COLOURS.map((c) => ({ query: c.query, label: c.label, swatch: c.hex }));

type Category = { id: string; slug: string; name: string };

/** Under the search box: quick collection chips, then Filters and what is showing. */
export function ExploreBarControls({
  quickCategories,
  onQuickCategory,
  onOpenFilters,
  activeFilterCount,
  summary,
}: {
  quickCategories: Category[];
  onQuickCategory: (slug: string) => void;
  onOpenFilters: () => void;
  activeFilterCount: number;
  summary: string;
}) {
  return (
    <>
      {quickCategories.length > 0 ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {quickCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => onQuickCategory(category.slug)}
              className="h-9 shrink-0 rounded-full bg-elevated px-3.5 text-sm text-muted transition-colors hover:text-fg"
            >
              {category.name}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onOpenFilters}
          className="mw-glass-button inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-fg transition-colors active:scale-[0.98]"
        >
          <SlidersHorizontal className="size-4" strokeWidth={1.8} />
          Filters
          {activeFilterCount > 0 ? (
            <span className="grid size-5 place-items-center rounded-full bg-fg text-[11px] font-semibold text-bg">
              {activeFilterCount}
            </span>
          ) : null}
        </button>

        <span className="min-w-0 truncate text-xs text-subtle">{summary}</span>
      </div>
    </>
  );
}

/** The bottom sheet behind the Filters button. Phones only. */
export function ExploreFilterSheet<Device extends string, Sort extends string>({
  devices,
  device,
  onDevice,
  sorts,
  sort,
  onSort,
  categories,
  categorySlug,
  onCategory,
  onVibe,
  onColour,
  popular,
  onPopular,
  hasCustomFilters,
  onClear,
  onClose,
}: {
  devices: ReadonlyArray<{ id: Device; label: string }>;
  device: Device;
  onDevice: (id: Device) => void;
  sorts: ReadonlyArray<{ id: Sort; label: string }>;
  sort: Sort;
  onSort: (id: Sort) => void;
  categories: Category[];
  categorySlug: string | undefined;
  onCategory: (slug: string | undefined) => void;
  onVibe: (term: string) => void;
  onColour: (query: string) => void;
  /** Empty hides the section. */
  popular: string[];
  onPopular: (term: string) => void;
  hasCustomFilters: boolean;
  onClear: () => void;
  onClose: () => void;
}) {
  // The page behind stays put while the sheet is open.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Explore filters">
      <button
        type="button"
        aria-label="Close filters"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
      />

      <div className="mw-sheet mw-glass mw-glass-panel absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-[28px] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted/35" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-subtle">Refine results</p>
            <h2 className="mt-1 font-display text-2xl text-fg">Filters</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mw-glass-button grid size-10 place-items-center rounded-full text-muted"
            aria-label="Close filters"
          >
            <X className="size-4" />
          </button>
        </div>

        <section className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Device</p>
          <div className="flex flex-wrap gap-2">
            {devices.map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => onDevice(filter.id)}
                className={cn(
                  "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
                  device === filter.id ? "bg-fg text-bg" : "bg-elevated text-muted hover:text-fg",
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Sort by</p>
          <div className="flex flex-wrap gap-2">
            {sorts.map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => onSort(filter.id)}
                className={cn(
                  "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
                  sort === filter.id ? "bg-fg text-bg" : "bg-elevated text-muted hover:text-fg",
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </section>

        {categories.length > 0 ? (
          <section className="mt-6">
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Category</p>
            <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => onCategory(undefined)}
                className={cn(
                  "h-9 rounded-full px-4 text-sm font-medium transition-colors",
                  !categorySlug ? "bg-fg text-bg" : "bg-elevated text-muted",
                )}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => onCategory(category.slug === categorySlug ? undefined : category.slug)}
                  className={cn(
                    "h-9 rounded-full px-4 text-sm font-medium transition-colors",
                    categorySlug === category.slug ? "bg-fg text-bg" : "bg-elevated text-muted",
                  )}
                >
                  {category.name}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Find by vibe</p>
          <div className="flex flex-wrap gap-2">
            {vibeChips.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => onVibe(term)}
                className="h-9 rounded-full bg-elevated px-3 text-sm capitalize text-muted"
              >
                {term}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Browse by color</p>
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {colorChips.map((color) => (
              <button
                key={color.query}
                type="button"
                onClick={() => onColour(color.query)}
                className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-elevated px-3 text-sm text-muted active:scale-[0.98]"
              >
                <span className="size-4 rounded-full border border-white/20 shadow-sm" style={{ backgroundColor: color.swatch }} aria-hidden="true" />
                {color.label}
              </button>
            ))}
          </div>
        </section>

        {popular.length > 0 ? (
          <section className="mt-6">
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">{t.explore.popularSearches}</p>
            <div className="flex flex-wrap gap-2">
              {popular.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onPopular(term)}
                  className="h-9 rounded-full bg-elevated px-3 text-sm text-muted"
                >
                  {term}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <div className="sticky bottom-0 mt-7 flex gap-2 border-t border-border bg-bg/95 py-3 backdrop-blur-xl">
          {hasCustomFilters ? (
            <button
              type="button"
              onClick={onClear}
              className="h-11 flex-1 rounded-full border border-border text-sm font-medium text-muted"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-full bg-fg text-sm font-medium text-bg"
          >
            Show wallpapers
          </button>
        </div>
      </div>
    </div>
  );
}
