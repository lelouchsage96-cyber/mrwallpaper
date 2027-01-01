import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Clock3, LoaderCircle, Search, TrendingUp, X } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getBannerIndex, getPfpIndex } from "@/lib/server/api";
import { mixCards, useShelf } from "@/lib/pro/use-my-pro";
import { getSearchMetaV2, searchWallpapersV2 } from "@/lib/server/search-v2";
import type { Category, WallpaperCard } from "@/lib/types";
import { kindQueryHref, parseKindQuery } from "@/lib/search-kind";
import { type SearchMode, searchModeFor, wallpaperSearchTarget } from "@/lib/site-section";
import { cn } from "@/lib/utils";

const RECENT_SEARCH_KEY = "mrwallpaper.search.recent.v1";
const MAX_RECENT_SEARCHES = 6;
const FALLBACK_POPULAR = ["motivational", "bible verse", "amoled", "anime", "cars", "nature"];
function readRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_SEARCH_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string").slice(0, MAX_RECENT_SEARCHES)
      : [];
  } catch {
    return [];
  }
}

function writeRecentSearches(values: string[]) {
  try {
    window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(values));
  } catch {
    // Search still works when local storage is unavailable.
  }
}

function rememberSearch(value: string) {
  const clean = value.trim();
  if (!clean) return readRecentSearches();
  const next = [
    clean,
    ...readRecentSearches().filter((item) => item.toLocaleLowerCase() !== clean.toLocaleLowerCase()),
  ].slice(0, MAX_RECENT_SEARCHES);
  writeRecentSearches(next);
  return next;
}

function useDiscovery(active: boolean, query: string, mode: SearchMode = "wallpaper") {
  const [categories, setCategories] = useState<Category[]>([]);
  const [popular, setPopular] = useState<string[]>(FALLBACK_POPULAR);
  const [results, setResults] = useState<WallpaperCard[]>([]);
  const [loading, setLoading] = useState(false);
  const loadedMeta = useRef<SearchMode | null>(null);

  useEffect(() => {
    if (!active || loadedMeta.current === mode) return;
    loadedMeta.current = mode;
    if (mode !== "wallpaper") {
      setCategories([]);
      setPopular([]);
    }
    let cancelled = false;
    const request =
      mode === "pfp"
        ? getPfpIndex({ data: { page: 1 } }).then((meta) => ({
            categories: meta.categories,
            popular: [] as string[],
          }))
        : mode === "banner"
          ? getBannerIndex({ data: { page: 1 } }).then((meta) => ({
              categories: meta.categories as Category[],
              popular: [] as string[],
            }))
          : getSearchMetaV2();

    void request
      .then((meta) => {
        if (cancelled) return;
        setCategories(meta.categories);
        setPopular(mode !== "wallpaper" ? [] : meta.popular.length ? meta.popular : FALLBACK_POPULAR);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [active, mode]);

  useEffect(() => {
    const term = query.trim();
    if (!active || term.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      // "anime banner" looks in banners for "anime", whatever page this is.
      const named = parseKindQuery(term);
      const kind = named?.kind ?? mode;
      const q = named ? named.rest || undefined : term;
      const request =
        kind === "pfp"
          ? getPfpIndex({ data: { q, page: 1 } }).then((response) => response.items)
          : kind === "banner"
            ? getBannerIndex({ data: { q, page: 1 } }).then((response) => response.items)
            : searchWallpapersV2({
              data: { q: term, sort: "trending", offset: 0, device: "all" },
            }).then((response) => response.items);

      void request
        .then((items) => {
          if (!cancelled) setResults(items.slice(0, 8));
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, query, mode]);

  const shelf = useShelf();
  const named = parseKindQuery(query.trim())?.kind ?? mode;
  const mine = active && named === "wallpaper" && query.trim().length >= 2 ? shelf.find({ q: query }).slice(0, 3) : [];
  return { categories, popular, results: mixCards(results, mine, { places: [1, 3, 5], rest: true }).slice(0, 8), loading };
}

function ResultRow({
  wallpaper,
  active = false,
  onSelect,
  square = false,
  wide = false,
}: {
  wallpaper: WallpaperCard;
  active?: boolean;
  onSelect: () => void;
  square?: boolean;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors duration-150",
        active ? "bg-surface" : "hover:bg-surface",
      )}
    >
      <img
        src={wallpaper.thumbnailUrl || `/wallpapers/${wallpaper.id}.jpg`}
        alt=""
        width={wide ? 96 : 48}
        height={square ? 48 : wide ? 40 : 72}
        loading="lazy"
        className={
          wide
            ? "h-10 w-24 shrink-0 rounded-md bg-surface object-cover"
            : square
              ? "size-12 shrink-0 rounded-md bg-surface object-cover"
              : "h-16 w-11 shrink-0 rounded-md bg-surface object-cover"
        }
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-fg">{wallpaper.title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">{wallpaper.categoryName}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-subtle" strokeWidth={1.7} aria-hidden="true" />
    </button>
  );
}

function Discovery({
  recent,
  popular,
  categories,
  onSearch,
  onCategory,
  onRemoveRecent,
  onClearRecent,
}: {
  recent: string[];
  popular: string[];
  categories: Category[];
  onSearch: (term: string) => void;
  onCategory: (category: Category) => void;
  onRemoveRecent: (term: string) => void;
  onClearRecent: () => void;
}) {
  return (
    <div className="space-y-6">
      {recent.length > 0 ? (
        <section>
          <div className="mb-2 flex items-center justify-between gap-4">
            <p className="text-xs font-medium tracking-[0.14em] text-muted uppercase">Recent</p>
            <button type="button" onClick={onClearRecent} className="min-h-10 px-2 text-xs text-muted hover:text-fg">
              Clear
            </button>
          </div>
          <div className="space-y-1">
            {recent.map((term) => (
              <div key={term} className="flex min-h-11 items-center rounded-lg hover:bg-surface">
                <button
                  type="button"
                  onClick={() => onSearch(term)}
                  className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left text-sm text-fg/80 hover:text-fg"
                >
                  <Clock3 className="size-4 shrink-0 text-subtle" strokeWidth={1.7} />
                  <span className="truncate">{term}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${term}`}
                  onClick={() => onRemoveRecent(term)}
                  className="grid size-10 place-items-center text-subtle hover:text-fg"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {popular.length > 0 ? (
        <section>
          <div className="mb-2 flex items-center gap-2">
            <TrendingUp className="size-4 text-subtle" strokeWidth={1.7} />
            <p className="text-xs font-medium tracking-[0.14em] text-muted uppercase">Popular</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {popular.slice(0, 8).map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => onSearch(term)}
                className="min-h-10 rounded-full bg-surface px-3.5 text-sm text-fg/80 hover:text-fg"
              >
                {term}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {categories.length > 0 ? (
        <section>
          <p className="mb-2 text-xs font-medium tracking-[0.14em] text-muted uppercase">Categories</p>
          <div className="flex flex-wrap gap-2">
            {categories.slice(0, 8).map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => onCategory(category)}
                className="min-h-10 rounded-full bg-surface px-3.5 text-sm text-fg/80 hover:text-fg"
              >
                {category.name}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function DesktopSearch() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const pageMode = searchModeFor(pathname);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [highlighted, setHighlighted] = useState(-1);
  const { categories, popular, results, loading } = useDiscovery(open, query, pageMode);
  const term = query.trim();
  // What the results are: the kind the search names, or this page's own.
  const mode = parseKindQuery(term)?.kind ?? pageMode;

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => setHighlighted(-1), [query]);

  function runSearch(value: string) {
    const clean = value.trim();
    if (!clean) return;
    setRecent(rememberSearch(clean));
    setOpen(false);
    const named = parseKindQuery(clean);
    if (named) {
      void navigate({ href: kindQueryHref(named) });
    } else if (pageMode === "pfp") {
      void navigate({ to: "/pfps", search: { q: clean } });
    } else if (pageMode === "banner") {
      void navigate({ to: "/banners", search: { q: clean } });
    } else if (wallpaperSearchTarget(pathname) === "/wallpapers") {
      void navigate({ to: "/wallpapers", search: { q: clean } });
    } else {
      void navigate({ to: "/app/explore", search: { q: clean, device: "all" } });
    }
  }

  function openWallpaper(wallpaper: WallpaperCard) {
    if (term) setRecent(rememberSearch(term));
    setOpen(false);
    if (mode === "pfp") {
      void navigate({ to: "/pfp/$id", params: { id: wallpaper.slug || wallpaper.id } });
    } else if (mode === "banner") {
      void navigate({ to: "/banner/$id", params: { id: wallpaper.slug || wallpaper.id } });
    } else {
      void navigate({ to: "/wallpaper/$id", params: { id: wallpaper.slug || wallpaper.id } });
    }
  }

  function openCategory(category: Category) {
    setOpen(false);
    if (pageMode === "pfp") {
      void navigate({ to: "/pfps/$slug", params: { slug: category.slug } });
    } else if (pageMode === "banner") {
      void navigate({ to: "/banners/$slug", params: { slug: category.slug } });
    } else if (wallpaperSearchTarget(pathname) === "/wallpapers") {
      void navigate({ to: "/wallpapers/$slug", params: { slug: category.slug } });
    } else {
      void navigate({ to: "/app/explore", search: { category: category.slug } });
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      event.currentTarget.blur();
      return;
    }
    if (!results.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((value) => (value + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((value) => (value <= 0 ? results.length - 1 : value - 1));
    } else if (event.key === "Enter" && highlighted >= 0) {
      event.preventDefault();
      openWallpaper(results[highlighted]);
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          runSearch(query);
        }}
        className={cn(
          "mw-glass-button flex h-11 items-center rounded-xl transition-shadow duration-150",
          open && "ring-2 ring-ring",
        )}
      >
        <Search className="ml-3.5 size-4 shrink-0 text-subtle" strokeWidth={1.75} />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => {
            setRecent(readRecentSearches());
            setOpen(true);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={pageMode === "pfp" ? "Search PFPs..." : pageMode === "banner" ? "Search TikTok banners..." : "Search wallpapers, styles, quotes..."}
          aria-label={pageMode === "pfp" ? "Search PFPs" : pageMode === "banner" ? "Search TikTok banners" : "Search wallpapers"}
          aria-expanded={open}
          className="min-w-0 flex-1 bg-transparent px-3 text-sm text-fg outline-none placeholder:text-subtle"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="grid size-10 place-items-center text-subtle hover:text-fg"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </form>

      {open ? (
        <div className="mw-glass mw-glass-panel absolute inset-x-0 top-[calc(100%+0.5rem)] z-50 max-h-[70vh] overflow-y-auto rounded-2xl p-3">
          {term.length >= 2 ? (
            <div role="listbox" aria-label="Search results">
              {loading ? (
                <div className="flex min-h-24 items-center justify-center text-muted">
                  <LoaderCircle className="size-5 animate-spin" />
                </div>
              ) : results.length > 0 ? (
                <div className="space-y-1">
                  {results.map((wallpaper, index) => (
                    <ResultRow
                      key={wallpaper.id}
                      wallpaper={wallpaper}
                      active={index === highlighted}
                      onSelect={() => openWallpaper(wallpaper)}
                      square={mode === "pfp"}
                      wide={mode === "banner"}
                    />
                  ))}
                </div>
              ) : (
                <p className="px-2 py-5 text-sm text-muted">No close matches yet.</p>
              )}
              <button
                type="button"
                onClick={() => runSearch(query)}
                className="mt-2 flex min-h-11 w-full items-center justify-between rounded-lg px-2 text-sm font-medium text-fg hover:bg-surface"
              >
                <span>{mode === "pfp" ? "See all PFPs" : mode === "banner" ? "See all banners" : "See all results"} for “{term}”</span>
                <ArrowRight className="size-4" />
              </button>
            </div>
          ) : (
            <Discovery
              recent={recent}
              popular={popular}
              categories={categories}
              onSearch={(value) => {
                setQuery(value);
                runSearch(value);
              }}
              onCategory={openCategory}
              onRemoveRecent={(value) => {
                const next = recent.filter((item) => item !== value);
                setRecent(next);
                writeRecentSearches(next);
              }}
              onClearRecent={() => {
                setRecent([]);
                writeRecentSearches([]);
              }}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}

export function MobileSearchOverlay({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const { categories, popular, results, loading } = useDiscovery(open, query);
  const term = query.trim();
  const kind = parseKindQuery(term)?.kind;

  useEffect(() => {
    if (!open) return;
    setRecent(readRecentSearches());
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = oldOverflow;
    };
  }, [open]);

  if (!open) return null;

  function runSearch(value: string) {
    const clean = value.trim();
    if (!clean) return;
    setRecent(rememberSearch(clean));
    onOpenChange(false);
    const named = parseKindQuery(clean);
    if (named) void navigate({ href: kindQueryHref(named) });
    else void navigate({ to: "/app/explore", search: { q: clean, device: "all" } });
  }

  function openWallpaper(wallpaper: WallpaperCard) {
    if (term) setRecent(rememberSearch(term));
    onOpenChange(false);
    const params = { id: wallpaper.slug || wallpaper.id };
    if (kind === "pfp") void navigate({ to: "/pfp/$id", params });
    else if (kind === "banner") void navigate({ to: "/banner/$id", params });
    else void navigate({ to: "/wallpaper/$id", params });
  }

  // Portal outside the animated Home page so iOS does not rasterize or stack
  // the modal beneath the fixed bottom navigation.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search wallpapers"
      onKeyDown={(event) => { if (event.key === "Escape") onOpenChange(false); }}
      className="fixed inset-0 z-[100] overflow-y-auto overscroll-contain bg-bg px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top,0px)+1rem)] lg:hidden"
    >
      <div className="mx-auto max-w-xl">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Close search"
            onClick={() => onOpenChange(false)}
            className="grid size-11 shrink-0 place-items-center rounded-full text-fg transition-colors hover:bg-surface"
          >
            <ArrowLeft className="size-[22px]" strokeWidth={2.1} />
          </button>
          <form
            role="search"
            className="mw-search-field flex h-12 min-w-0 flex-1 items-center rounded-2xl"
            onSubmit={(event) => {
              event.preventDefault();
              runSearch(query);
            }}
          >
            <Search className="ml-3 size-5 shrink-0 text-fg/80" strokeWidth={2} />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search wallpapers..."
              aria-label="Search wallpapers"
              className="min-w-0 flex-1 bg-transparent px-3 text-base font-medium text-fg outline-none placeholder:text-fg/70"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="grid size-11 place-items-center text-subtle"
              >
                <X className="size-5" />
              </button>
            ) : null}
          </form>
        </div>

        <div className="mt-5">
          {term.length >= 2 ? (
            <div>
              {loading ? (
                <div className="grid min-h-40 place-items-center text-muted">
                  <LoaderCircle className="size-6 animate-spin" />
                </div>
              ) : results.length > 0 ? (
                <div role="listbox" aria-label="Search results" className="space-y-1">
                  {results.map((wallpaper) => (
                    <ResultRow key={wallpaper.id} wallpaper={wallpaper} onSelect={() => openWallpaper(wallpaper)} square={kind === "pfp"} wide={kind === "banner"} />
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-sm text-muted">No close matches yet.</p>
              )}
              <button
                type="button"
                onClick={() => runSearch(query)}
                className="mt-3 flex min-h-12 w-full items-center justify-between rounded-xl bg-elevated px-4 text-sm font-medium text-fg"
              >
                <span>See all results for “{term}”</span>
                <ArrowRight className="size-4" />
              </button>
            </div>
          ) : (
            <Discovery
              recent={recent}
              popular={popular}
              categories={categories}
              onSearch={(value) => {
                setQuery(value);
                runSearch(value);
              }}
              onCategory={(category) => {
                onOpenChange(false);
                void navigate({ to: "/app/explore", search: { category: category.slug } });
              }}
              onRemoveRecent={(value) => {
                const next = recent.filter((item) => item !== value);
                setRecent(next);
                writeRecentSearches(next);
              }}
              onClearRecent={() => {
                setRecent([]);
                writeRecentSearches([]);
              }}
            />
          )}
        </div>
      </div>
    </div>
  , document.body);
}
