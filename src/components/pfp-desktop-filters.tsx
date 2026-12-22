import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ArrowDownUp, Check, ChevronDown, Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
      <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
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

/**
 * Filters on phones and tablets: a sort button and a row of category chips
 * you can swipe through, always on screen under the search box, so picking a
 * category is one tap instead of opening a sheet. Sort choices open a small
 * sheet. Every choice keeps the search and the other filter.
 */
export function PfpMobileFilters({ categories, categorySlug = null, sort = "trending", q }: FilterProps) {
  const [sortOpen, setSortOpen] = useState(false);
  const strip = useRef<HTMLElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const sortLabel = PFP_SORTS.find((option) => option.id === sort)?.label ?? "Trending";
  const closeSort = useCallback(() => setSortOpen(false), []);

  // Bring the chosen category into view, and show edge fades only where the
  // row can scroll further.
  useEffect(() => {
    const row = strip.current;
    if (!row) return;
    const active = row.querySelector<HTMLElement>('[aria-current="page"]');
    if (active && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
    }
    const update = () =>
      setFade({ left: row.scrollLeft > 4, right: row.scrollLeft + row.clientWidth < row.scrollWidth - 4 });
    update();
    row.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      row.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [categorySlug, categories.length]);

  const chip =
    "inline-flex h-10 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-3.5 text-sm font-medium transition-colors active:scale-[0.97]";

  return (
    <>
      <div className="mt-3 flex items-center gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setSortOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={sortOpen}
          aria-label={`Sort: ${sortLabel}`}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors active:scale-[0.97]",
            sort !== "trending" ? "bg-fg text-bg" : "mw-glass-button text-fg",
          )}
        >
          <ArrowDownUp className="size-4" strokeWidth={1.8} aria-hidden="true" />
          <span className="max-w-[6.5rem] truncate">{sortLabel}</span>
          <ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
        </button>

        {categories.length > 0 ? (
          <div className="relative -mr-4 min-w-0 flex-1">
            <nav
              ref={strip}
              aria-label="PFP categories"
              className="flex gap-2 overflow-x-auto pr-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <SoftLink
                href={pfpHref({ category: null, sort, q })}
                aria-current={!categorySlug ? "page" : undefined}
                className={cn(chip, "pl-3.5", !categorySlug ? "bg-fg text-bg" : "bg-elevated text-fg")}
              >
                All
              </SoftLink>
              {categories.map((category) => {
                const active = categorySlug === category.slug;
                return (
                  <SoftLink
                    key={category.id}
                    href={pfpHref({ category: active ? null : category.slug, sort, q })}
                    aria-current={active ? "page" : undefined}
                    aria-label={active ? `${category.name} (selected, tap to show all)` : category.name}
                    className={cn(chip, !category.coverUrl && "pl-3.5", active ? "bg-fg text-bg" : "bg-elevated text-fg")}
                  >
                    {category.coverUrl ? (
                      <img
                        src={category.coverUrl}
                        alt=""
                        width={28}
                        height={28}
                        loading="lazy"
                        decoding="async"
                        className="size-7 rounded-full object-cover ring-1 ring-black/10"
                      />
                    ) : null}
                    {category.name}
                    {active ? <X className="size-3.5 opacity-70" aria-hidden="true" /> : null}
                  </SoftLink>
                );
              })}
            </nav>
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-bg to-transparent transition-opacity",
                fade.left ? "opacity-100" : "opacity-0",
              )}
            />
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-bg to-transparent transition-opacity",
                fade.right ? "opacity-100" : "opacity-0",
              )}
            />
          </div>
        ) : null}
      </div>

      {/* Rendered at the page root: the sticky bar's backdrop blur would
          otherwise trap the fixed sheet inside the bar. */}
      {sortOpen && typeof document !== "undefined"
        ? createPortal(<SortSheet categorySlug={categorySlug} sort={sort} q={q} onClose={closeSort} />, document.body)
        : null}
    </>
  );
}

function SortSheet({
  categorySlug,
  sort,
  q,
  onClose,
}: {
  categorySlug: string | null;
  sort: PfpSort;
  q?: string;
  onClose: () => void;
}) {
  const firstOption = useRef<HTMLAnchorElement>(null);
  const href = useRouterState({ select: (state) => state.location.href });
  const opened = useRef(href);

  // Close once a choice has navigated.
  useEffect(() => {
    if (href !== opened.current) onClose();
  }, [href, onClose]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    firstOption.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Sort PFPs">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
      />
      <div className="mw-sheet mw-glass mw-glass-panel absolute inset-x-0 bottom-0 rounded-t-[28px] px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted/35" aria-hidden="true" />
        <div className="flex items-center justify-between px-2 pb-2">
          <h2 className="font-display text-xl text-fg">Sort by</h2>
          <button
            type="button"
            onClick={onClose}
            className="mw-glass-button grid size-9 place-items-center rounded-full text-muted"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>
        <ul className="space-y-1">
          {PFP_SORTS.map((option, index) => {
            const active = option.id === sort;
            return (
              <li key={option.id}>
                <SoftLink
                  ref={index === 0 ? firstOption : undefined}
                  href={pfpHref({ category: categorySlug, sort: option.id, q })}
                  rel={option.id === "trending" ? undefined : "nofollow"}
                  aria-current={active ? "page" : undefined}
                  onClick={onClose}
                  className={cn(
                    "flex h-12 items-center justify-between rounded-2xl px-4 text-[15px] transition-colors",
                    active ? "bg-elevated font-medium text-fg" : "text-muted active:bg-elevated",
                  )}
                >
                  {option.label}
                  {active ? <Check className="size-4" aria-hidden="true" /> : null}
                </SoftLink>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
