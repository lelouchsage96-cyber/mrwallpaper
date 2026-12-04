import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SoftLink } from "@/components/soft-link";
import { Input } from "@/components/ui/input";
import { PFP_SORTS, pfpHref, type PfpSort } from "@/lib/pfp-filters";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";

export type { PfpSort } from "@/lib/pfp-filters";

type FilterProps = {
  categories: Category[];
  categorySlug?: string | null;
  sort?: PfpSort;
  q?: string;
};

/**
 * Search box for PFPs on phones and tablets. Searches inside the current
 * category and keeps the sort; a plain GET form so it works before hydration.
 */
export function PfpSearchForm({
  categorySlug = null,
  categoryName,
  sort = "trending",
  q,
}: Omit<FilterProps, "categories"> & { categoryName?: string }) {
  const navigate = useNavigate();
  const action = categorySlug ? `/pfps/${categorySlug}` : "/pfps";
  return (
    <form
      action={action}
      method="get"
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("q");
        const input = event.currentTarget.querySelector("input");
        input?.blur();
        void navigate({ href: pfpHref({ category: categorySlug, sort, q: typeof value === "string" ? value : "" }) });
      }}
    >
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
      <Input
        // Remount when the search changes so the box shows the active query.
        key={q ?? ""}
        type="search"
        name="q"
        defaultValue={q || ""}
        placeholder={categoryName ? `Search ${categoryName.toLowerCase()} PFPs` : "Search PFPs"}
        aria-label={categoryName ? `Search ${categoryName} PFPs` : "Search PFPs"}
        maxLength={80}
        enterKeyHint="search"
        className="mw-glass-button pl-10 pr-10 text-base sm:text-sm"
      />
      {sort !== "trending" ? <input type="hidden" name="sort" value={sort} /> : null}
      {q ? (
        <SoftLink
          href={pfpHref({ category: categorySlug, sort })}
          aria-label="Clear search"
          className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center text-muted hover:text-fg"
        >
          <X className="size-4" aria-hidden="true" />
        </SoftLink>
      ) : null}
    </form>
  );
}

export function PfpDesktopFilters({ categories, categorySlug = null, sort = "trending", q }: FilterProps) {
  const navigate = useNavigate();
  const pending = useRouterState({ select: (state) => state.status === "pending" });

  return (
    <div className="mw-glass hidden lg:sticky lg:top-[4.5rem] lg:z-30 lg:mt-5 lg:block lg:rounded-2xl lg:p-2">
      <div className="flex items-center gap-3">
        <div className="relative shrink-0">
          <select
            aria-label="PFP category"
            value={categorySlug || ""}
            onChange={(event) => {
              const next = event.target.value || null;
              void navigate({ href: pfpHref({ category: next, sort, q }) });
            }}
            className="h-10 min-w-48 appearance-none rounded-xl border border-border/70 bg-elevated/45 pl-3 pr-9 text-sm text-fg outline-none transition-colors hover:bg-elevated focus:border-fg/25"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
        </div>

        {q ? (
          <SoftLink
            href={pfpHref({ category: categorySlug, sort })}
            className="inline-flex h-9 min-w-0 items-center gap-2 rounded-full bg-elevated/70 pl-3.5 pr-2.5 text-sm text-fg ring-1 ring-border/70 transition-colors hover:bg-surface"
            aria-label={`Clear search “${q}”`}
          >
            <span className="truncate">
              <span className="text-muted">Search:</span> {q}
            </span>
            <X className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
          </SoftLink>
        ) : null}

        <div
          className={cn(
            "ml-auto flex min-w-0 items-center gap-1 rounded-xl bg-elevated/55 p-1 transition-opacity",
            pending && "opacity-70",
          )}
        >
          {PFP_SORTS.map((option) => (
            <SoftLink
              key={option.id}
              href={pfpHref({ category: categorySlug, sort: option.id, q })}
              rel={option.id === "trending" ? undefined : "nofollow"}
              aria-current={sort === option.id ? "page" : undefined}
              className={cn(
                "grid h-8 place-items-center rounded-lg px-3 text-xs font-medium transition-colors",
                sort === option.id ? "bg-fg text-bg" : "text-muted hover:bg-surface hover:text-fg",
              )}
            >
              {option.label}
            </SoftLink>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PfpMobileFilters({ categories, categorySlug = null, sort = "trending", q }: FilterProps) {
  const [open, setOpen] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const pathname = useRouterState({ select: (state) => state.location.href });
  const selectedCategory = useMemo(
    () => categories.find((category) => category.slug === categorySlug),
    [categories, categorySlug],
  );
  const sortLabel = PFP_SORTS.find((option) => option.id === sort)?.label ?? "Trending";
  const activeFilterCount = Number(Boolean(categorySlug)) + Number(sort !== "trending");

  // Close the sheet once a choice has navigated.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pill = "grid h-10 place-items-center rounded-full px-4 text-sm font-medium transition-colors";

  return (
    <>
      <div className="mt-3 flex items-center justify-between gap-3 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="mw-glass-button inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium text-fg transition-colors active:scale-[0.98]"
        >
          <SlidersHorizontal className="size-4" strokeWidth={1.8} />
          Filters
          {activeFilterCount > 0 ? (
            <span className="grid size-5 place-items-center rounded-full bg-fg text-[11px] font-semibold text-bg">
              {activeFilterCount}
            </span>
          ) : null}
        </button>

        <span className="min-w-0 truncate text-xs text-subtle">
          {selectedCategory?.name ?? "All categories"} · {sortLabel}
        </span>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="PFP filters">
          <button
            type="button"
            aria-label="Close filters"
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          <div className="mw-sheet mw-glass mw-glass-panel absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-[28px] pt-4">
            <div className="mx-auto mb-4 h-1 w-10 shrink-0 rounded-full bg-muted/35" aria-hidden="true" />

            <div className="flex shrink-0 items-center justify-between gap-3 px-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-subtle">Refine results</p>
                <h2 className="mt-1 font-display text-2xl text-fg">Filters</h2>
              </div>
              <button
                ref={closeButton}
                type="button"
                onClick={() => setOpen(false)}
                className="mw-glass-button grid size-10 place-items-center rounded-full text-muted"
                aria-label="Close filters"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
              <section className="mt-6">
                <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Sort by</p>
                <div className="flex flex-wrap gap-2">
                  {PFP_SORTS.map((option) => (
                    <SoftLink
                      key={option.id}
                      href={pfpHref({ category: categorySlug, sort: option.id, q })}
                      rel={option.id === "trending" ? undefined : "nofollow"}
                      aria-current={sort === option.id ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(pill, sort === option.id ? "bg-fg text-bg" : "bg-elevated text-muted")}
                    >
                      {option.label}
                    </SoftLink>
                  ))}
                </div>
              </section>

              {categories.length > 0 ? (
                <section className="mt-6">
                  <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Category</p>
                  <div className="flex flex-wrap gap-2">
                    <SoftLink
                      href={pfpHref({ category: null, sort, q })}
                      aria-current={!categorySlug ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(pill, !categorySlug ? "bg-fg text-bg" : "bg-elevated text-muted")}
                    >
                      All
                    </SoftLink>
                    {categories.map((category) => (
                      <SoftLink
                        key={category.id}
                        href={pfpHref({ category: category.slug, sort, q })}
                        aria-current={categorySlug === category.slug ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={cn(pill, categorySlug === category.slug ? "bg-fg text-bg" : "bg-elevated text-muted")}
                      >
                        {category.name}
                      </SoftLink>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>

            {activeFilterCount > 0 || q ? (
              <div className="shrink-0 border-t border-border px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
                <SoftLink
                  href="/pfps"
                  onClick={() => setOpen(false)}
                  className="grid h-11 w-full place-items-center rounded-full bg-elevated text-sm font-medium text-fg"
                >
                  {q ? "Clear search and filters" : "Clear filters"}
                </SoftLink>
              </div>
            ) : (
              <div className="h-[max(1rem,env(safe-area-inset-bottom))] shrink-0" aria-hidden="true" />
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
