import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, ErrorState } from "@/components/empty-state";
import { Input } from "@/components/ui/input";
import { TabletShapeGrid, WallpaperGrid, WallpaperGridSkeleton, type TabletShape } from "@/components/wallpaper-grid";
import { InfiniteSentinel } from "@/components/lazy";
import { proInserts, teased } from "@/components/pro-tile";
import { KindResults } from "@/components/other-kinds";
import { type KindQuery, parseKindQuery } from "@/lib/search-kind";
import { trackEvent } from "@/lib/analytics";
import { noindexHead } from "@/lib/seo";
import { resolveExploreCategory } from "@/lib/explore-links";
import { t } from "@/lib/i18n/en";
import { getAppConfig, getBannerIndex, getPfpIndex } from "@/lib/server/api";
import type { ProTeasers } from "@/lib/pro/catalog";
import { mixCards, useShelf } from "@/lib/pro/use-my-pro";
import { getProTeasers } from "@/lib/server/pro";
import { getSearchMetaV2, searchWallpapersV2 } from "@/lib/server/search-v2";
import type { Category, WallpaperCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ColourRow } from "@/components/colour-row";
import { COLOURS, colourForQuery } from "@/lib/colours";
import { parsePfpQuery } from "@/lib/pfp-filters";

type Sort = "latest" | "trending" | "downloads" | "favorites";
type Access = "free" | "premium";
type Device = "all" | "phone" | "tablet";
type ExploreSearch = { q?: string; category?: string; access?: Access; sort?: Sort; device?: Device; shape?: TabletShape };

const SEARCH_FILLER = new Set(["wallpaper", "wallpapers", "background", "backgrounds", "download", "free", "4k", "hd"]);
const deviceChips: { id: Device; label: string }[] = [
  { id: "phone", label: t.explore.device.phone },
  { id: "tablet", label: t.explore.device.tablet },
  { id: "all", label: t.explore.device.all },
];
const shapeChips: { id: TabletShape; label: string }[] = [
  { id: "landscape", label: "Landscape" },
  { id: "portrait", label: "Portrait" },
];
const sortChips: { id: Sort; label: string }[] = [
  { id: "trending", label: t.explore.sort.trending },
  { id: "latest", label: t.explore.sort.latest },
  { id: "downloads", label: t.explore.sort.downloads },
  { id: "favorites", label: t.explore.sort.favorites },
];

// Quick category chips on mobile: the first categories in the catalogue's own
// order, so they always use real slugs and follow the ops ordering.
const QUICK_CATEGORY_COUNT = 6;

const vibeChips = ["cute", "minimal", "calm", "faith", "discipline", "space"] as const;

// Same twelve colours as the catalogue and homepage.
const colorChips = COLOURS.map((c) => ({ query: c.query, label: c.label, swatch: c.hex }));

/**
 * What Explore last showed for each set of filters, for this tab only. Back from
 * a wallpaper then shows the same results at once, every page that was loaded,
 * so the scroll position lands on the wallpaper you came from instead of the
 * list loading again from the top.
 */
type SavedResults = {
  items: WallpaperCard[];
  offset: number;
  hasMore: boolean;
  showingSuggestions: boolean;
  correctedQuery: string | null;
  kindResults: KindMatches[];
};
/** Pro designs for the plain list, asked for once per visit. Undefined until they are known. */
let savedPro: ProTeasers | null | undefined;
/** Banners or PFPs that match the search, shown on this page. */
type KindMatches = { query: KindQuery; items: WallpaperCard[] };

function loadKind(query: KindQuery) {
  const data = { q: query.rest || undefined, page: 1 };
  return query.kind === "pfp" ? getPfpIndex({ data }) : getBannerIndex({ data });
}

/** A wallpaper search that came up short: the banners and PFPs that do match every word. */
async function matchesInOtherKinds(q: string): Promise<KindMatches[]> {
  const found = await Promise.all(
    (["banner", "pfp"] as const).map(async (kind): Promise<KindMatches> => {
      const query = { kind, rest: q };
      const result = await loadKind(query).catch(() => null);
      return { query, items: result && !result.relaxed && !result.correctedQuery ? (result.items as WallpaperCard[]) : [] };
    }),
  );
  return found.filter((entry) => entry.items.length > 0);
}

const savedResults = new Map<string, SavedResults>();
let savedMeta: { categories: Category[]; popular: string[] } | null = null;

function resultsKey(search: ExploreSearch): string {
  return JSON.stringify([search.q ?? "", search.category ?? "", search.access ?? "", search.sort ?? "", search.device ?? "", search.shape ?? ""]);
}

function fallbackTerms(value: string): string[] {
  return [...new Set(value.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").map((term) => term.trim()).filter((term) => term.length >= 2 && !SEARCH_FILLER.has(term)))]
    // Two fallback terms, not three: this fires in parallel after a search
    // that already came back empty, so each extra term is another cold query.
    .sort((a, b) => b.length - a.length).slice(0, 2);
}

export const Route = createFileRoute("/app/explore")({
  validateSearch: (s: Record<string, unknown>): ExploreSearch => ({
    // Untrimmed, so a space typed mid-search survives; numbers count too (?q=911).
    q: parsePfpQuery(s.q) ? String(s.q) : undefined,
    category: typeof s.category === "string" ? s.category : undefined,
    access: s.access === "free" || s.access === "premium" ? s.access : undefined,
    device: s.device === "tablet" || s.device === "all" || s.device === "phone" ? s.device : undefined,
    sort: s.sort === "latest" || s.sort === "trending" || s.sort === "downloads" || s.sort === "favorites" ? s.sort : undefined,
    shape: s.shape === "portrait" || s.shape === "landscape" ? s.shape : undefined,
  }),
  head: () => noindexHead("Explore", "/app/explore"),
  component: ExplorePage,
});

function ExplorePage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [q, setQ] = useState(search.q ?? "");
  const [debounced, setDebounced] = useState(search.q ?? "");
  const [restored] = useState(() => savedResults.get(resultsKey(search)) ?? null);
  const skipFirstLoad = useRef(Boolean(restored));
  const [categories, setCategories] = useState<Category[]>(() => savedMeta?.categories ?? []);
  // True once the category list has been fetched (or failed to). Until then a
  // `?category=` value cannot be checked, so the grid waits for it.
  const [categoriesReady, setCategoriesReady] = useState(() => Boolean(savedMeta));
  const [popular, setPopular] = useState<string[]>(() => savedMeta?.popular ?? []);
  const [items, setItems] = useState<WallpaperCard[]>(() => restored?.items ?? []);
  const [offset, setOffset] = useState(() => restored?.offset ?? 0);
  const [hasMore, setHasMore] = useState(() => restored?.hasMore ?? false);
  const [loading, setLoading] = useState(!restored);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  // A later page failed: what is already on screen stays, with a retry below.
  const [moreFailed, setMoreFailed] = useState(false);
  const [showingSuggestions, setShowingSuggestions] = useState(() => restored?.showingSuggestions ?? false);
  const [correctedQuery, setCorrectedQuery] = useState<string | null>(() => restored?.correctedQuery ?? null);
  const [kindResults, setKindResults] = useState<KindMatches[]>(() => restored?.kindResults ?? []);
  // The search names banners or PFPs, so they take the place of wallpapers.
  const kindOnly = items.length === 0 && kindResults.length > 0;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [barHidden, setBarHidden] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  // On phones the search and filter bar slides away while you scroll down
  // through wallpapers and comes back as soon as you scroll up. Small moves
  // are ignored so it doesn't flicker, and it always shows near the top.
  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const maxY = document.documentElement.scrollHeight - window.innerHeight;
        const y = Math.min(Math.max(window.scrollY, 0), Math.max(maxY, 0));
        if (y < 140) {
          setBarHidden(false);
          lastY = y;
          return;
        }
        const moved = y - lastY;
        if (Math.abs(moved) < 14) return;
        setBarHidden(moved > 0);
        lastY = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  const busy = useRef(false);
  // Bumped by every fresh search. A response from an older request (a slower
  // search, or a "load more" started before the filters changed) is dropped.
  const requestId = useRef(0);
  const debouncedRef = useRef(debounced);
  debouncedRef.current = debounced;
  const zeroTracked = useRef<string | null>(null);
  const access = search.access;
  const sort = search.sort ?? "trending";
  // `?category=` is matched against the full category list (the same list as
  // the dropdown). A match is used by its canonical slug; anything else falls
  // back to all categories. If the list could not be loaded, the value is
  // passed through as-is rather than silently dropped.
  const resolvedCategory = useMemo(() => resolveExploreCategory(search.category, categories), [search.category, categories]);
  const categorySlug = categories.length > 0 ? resolvedCategory?.slug : search.category;
  const categoryPending = Boolean(search.category) && !categoriesReady;
  // Searching covers all devices by default; plain browsing shows phone
  // wallpapers. Only a device the visitor picked is kept in the URL.
  const defaultDevice: Device = debounced ? "all" : "phone";
  const device: Device = search.device ?? defaultDevice;
  // Tablet browsing shows one shape at a time; landscape first.
  const shape: TabletShape | undefined = device === "tablet" ? search.shape ?? "landscape" : undefined;
  const selectedCategory = useMemo(() => categories.find((category) => category.slug === categorySlug), [categories, categorySlug]);
  const activeSummary = [deviceChips.find((item) => item.id === device)?.label, selectedCategory?.name, sortChips.find((item) => item.id === sort)?.label].filter(Boolean).join(" · ");
  const hasCustomFilters = Boolean(debounced || categorySlug || device !== defaultDevice || sort !== "trending" || access);
  const activeFilterCount = Number(Boolean(categorySlug)) + Number(device !== defaultDevice) + Number(sort !== "trending") + Number(Boolean(access));

  // A few Pro designs sit in the plain list only. The list waits a moment for
  // them, so no tile moves once it is on screen; without an answer it goes on.
  const [pro, setPro] = useState(savedPro);
  const plain = !hasCustomFilters && !shape;
  const shelf = useShelf();
  const waitingForPro = !restored && ((plain && pro === undefined) || shelf.waiting);
  const inserts = plain && !shelf.member ? proInserts(pro, { free: 5, locked: [11, 20] }) : [];
  useEffect(() => {
    if (savedPro !== undefined) return;
    const late = window.setTimeout(() => setPro((now) => (now === undefined ? null : now)), 700);
    void getProTeasers()
      .catch(() => null)
      .then((teasers) => {
        savedPro = teasers;
        setPro((now) => (now === undefined ? teasers : now));
      });
    return () => window.clearTimeout(late);
  }, []);

  // A member's early access and Pro wallpapers sit among the others, in every list but the two that count downloads and saves.
  const ended = !hasMore || showingSuggestions;
  const shown = useMemo(() => {
    if (!shelf.member || loading || kindOnly || access || sort === "downloads" || sort === "favorites" || categoryPending) return items;
    const mine = shelf.find({ q: correctedQuery ?? debounced, category: categorySlug, device, shape }, plain ? teased(pro, ["free", 0, 1]) : []);
    // Only loosely like the search: what matches every word comes first.
    if (debounced && showingSuggestions) return mixCards(items, mine, { places: mine.map((_, at) => at), rest: true });
    if (debounced) return mixCards(items, mine, { places: [1, 4, 7], every: 2, rest: ended });
    if (sort === "latest") return mixCards(items, mine, { places: [1], every: 1, rest: ended });
    return mixCards(items, mine, { places: [5, 12, 22], every: 3, rest: ended });
  }, [shelf, items, loading, kindOnly, access, sort, categoryPending, correctedQuery, debounced, categorySlug, device, shape, plain, pro, ended, showingSuggestions]);

  // Search results are ordered by how well they match, so they carry no rank.
  const trendingFeatures =
    sort === "trending" && !debounced
      ? items.slice(0, 3).map((wallpaper, index) => ({
          id: wallpaper.id,
          label: `#${index + 1} Trending`,
        }))
      : undefined;

  useEffect(() => {
    void getSearchMetaV2()
      .then((meta) => {
        savedMeta = { categories: meta.categories, popular: meta.popular };
        setCategories(meta.categories);
        setPopular(meta.popular);
      })
      .catch(() => undefined)
      .finally(() => setCategoriesReady(true));
    void getAppConfig().then((config) => {
      if (!config.featureFlags.premium_enabled && search.access) {
        void navigate({ to: "/app/explore", search: { q: search.q, category: search.category, sort: search.sort, device: search.device }, replace: true });
      }
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    // 250 ms fired a server search on nearly every keystroke pause. Typing a
    // six-letter word could run half a dozen searches; this runs one or two.
    const id = window.setTimeout(() => setDebounced(q.trim()), 450);
    return () => window.clearTimeout(id);
  }, [q]);

  useEffect(() => {
    // Sync only when the URL changed from outside (a chip, a link, the top
    // search bar). When it is just catching up with what was typed, syncing
    // would wipe letters typed since.
    const next = search.q ?? "";
    if (next === debouncedRef.current) return;
    setQ(next);
    setDebounced(next);
  }, [search.q]);

  useEffect(() => {
    if (!filtersOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [filtersOpen]);

  useEffect(() => {
    // Bring the URL in line with what is shown: an unknown category is
    // removed, and a loosely written one ("Bible Verses") becomes its slug.
    if (!categoriesReady || categories.length === 0 || !search.category) return;
    if (resolvedCategory?.slug === search.category) return;
    setSearch({ q: search.q, category: resolvedCategory?.slug, access, sort: search.sort, device: search.device });
  }, [categoriesReady, categories, search.category]);

  function setSearch(next: ExploreSearch) {
    void navigate({
      to: "/app/explore",
      search: {
        q: next.q || undefined,
        category: next.category,
        access: next.access,
        device: next.device && next.device !== (next.q ? "all" : "phone") ? next.device : undefined,
        sort: next.sort && next.sort !== "trending" ? next.sort : undefined,
        // Sort, category and search changes keep the tablet shape that is showing.
        shape: next.device === "tablet" && ("shape" in next ? next.shape : search.shape) === "portrait" ? "portrait" : undefined,
      },
      replace: true,
    });
  }

  function clearFilters() {
    setQ("");
    setDebounced("");
    void navigate({ to: "/app/explore", search: {}, replace: true });
  }

  async function closestMatches(): Promise<WallpaperCard[]> {
    const terms = fallbackTerms(debounced);
    if (!terms.length) return [];
    const responses = await Promise.all(terms.map((term) => searchWallpapersV2({ data: { q: term, access, sort, offset: 0, categorySlug, device } }).catch(() => ({ items: [] as WallpaperCard[], offset: 0, hasMore: false }))));
    const seen = new Set<string>();
    const merged: WallpaperCard[] = [];
    for (const response of responses) {
      for (const wallpaper of response.items) {
        if (seen.has(wallpaper.id)) continue;
        seen.add(wallpaper.id);
        merged.push(wallpaper);
        if (merged.length >= 24) return merged;
      }
    }
    return merged;
  }

  function load(reset: boolean) {
    if (!reset && (busy.current || showingSuggestions)) return;
    busy.current = true;
    if (reset && items.length === 0) setLoading(true); else setRefreshing(true);
    setError(false);
    setMoreFailed(false);
    if (reset) setShowingSuggestions(false);
    const nextOffset = reset ? 0 : offset;
    const id = reset ? ++requestId.current : requestId.current;
    const stale = () => id !== requestId.current;
    void (async () => {
      try {
        const kindQuery = reset ? parseKindQuery(debounced) : null;
        if (kindQuery) {
          const found = await loadKind(kindQuery);
          if (stale()) return;
          if (found.items.length > 0) {
            setKindResults([{ query: { ...kindQuery, rest: found.correctedQuery ?? kindQuery.rest }, items: found.items as WallpaperCard[] }]);
            setItems([]); setOffset(0); setHasMore(false); setCorrectedQuery(null);
            return;
          }
        }
        const res = await searchWallpapersV2({ data: { q: debounced || undefined, access, sort, offset: nextOffset, categorySlug, device, shape } });
        if (stale()) return;
        let others: KindMatches[] = [];
        if (reset && debounced && !kindQuery && (res.items.length === 0 || res.relaxed || res.correctedQuery)) {
          others = await matchesInOtherKinds(debounced);
          if (stale()) return;
        }
        if (reset) setKindResults(others);
        if (reset) setShowingSuggestions(Boolean(res.relaxed));
        if (reset) setCorrectedQuery(res.correctedQuery ?? null);
        if (reset && debounced && res.items.length === 0) {
          const trackKey = [debounced.toLowerCase(), categorySlug ?? "", device, sort, access ?? ""].join("|");
          if (zeroTracked.current !== trackKey) {
            zeroTracked.current = trackKey;
            trackEvent("search_zero_results", { searchQuery: debounced, categorySlug, metadata: { device, sort, access: access ?? "all" } });
          }
          const suggestions = await closestMatches();
          if (stale()) return;
          if (suggestions.length > 0) {
            setItems(suggestions); setOffset(0); setHasMore(false); setShowingSuggestions(true); return;
          }
        }
        setItems((prev) => reset ? res.items : [...prev, ...res.items]);
        setOffset(res.offset); setHasMore(res.hasMore);
      } catch {
        if (stale()) return;
        if (reset) setError(true); else setMoreFailed(true);
      }
      finally {
        if (!stale()) { busy.current = false; setLoading(false); setRefreshing(false); }
      }
    })();
  }

  useEffect(() => {
    if (categoryPending) return;
    if (skipFirstLoad.current) {
      // Came back to results already on screen: keep them as they are.
      skipFirstLoad.current = false;
      return;
    }
    load(true);
  }, [debounced, access, sort, categorySlug, device, shape, categoryPending]);

  useEffect(() => {
    if (loading || error || (items.length === 0 && kindResults.length === 0)) return;
    const key = resultsKey({ q: debounced || undefined, category: search.category, access, sort: search.sort, device: search.device, shape: search.shape });
    savedResults.delete(key);
    savedResults.set(key, { items, offset, hasMore, showingSuggestions, correctedQuery, kindResults });
    if (savedResults.size > 12) savedResults.delete(savedResults.keys().next().value!);
  }, [items, offset, hasMore, loading, kindResults]);
  useEffect(() => {
    if (debounced === (search.q ?? "")) return;
    setSearch({ q: debounced || undefined, category: categorySlug, access, sort, device: search.device });
  }, [debounced]);

  const deviceButtons = deviceChips.map((filter) => (
    <button
      key={filter.id}
      type="button"
      onClick={() => setSearch({ q: debounced || undefined, category: categorySlug, access, sort, device: filter.id })}
      className={cn(
        "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
        device === filter.id ? "bg-fg text-bg" : "bg-elevated text-muted hover:text-fg",
      )}
    >
      {filter.label}
    </button>
  ));

  const sortButtons = sortChips.map((filter) => (
    <button
      key={filter.id}
      type="button"
      onClick={() => setSearch({ q: debounced || undefined, category: categorySlug, access, sort: filter.id, device })}
      className={cn(
        "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
        sort === filter.id ? "bg-fg text-bg" : "bg-elevated text-muted hover:text-fg",
      )}
    >
      {filter.label}
    </button>
  ));

  return (
    <div className="px-4 pt-5 lg:px-6 lg:pt-5 xl:px-8">
      <h1 className="font-display text-3xl text-fg lg:hidden">{t.explore.title}</h1>

      <div
        className={cn(
          "sticky top-[env(safe-area-inset-top)] z-30 -mx-4 mt-4 border-y border-border/60 bg-bg/94 px-4 py-3 backdrop-blur-xl transition-transform duration-300 ease-out will-change-transform motion-reduce:transition-none lg:hidden",
          barHidden && !filtersOpen && !searchFocused && "pointer-events-none [transform:translateY(calc(-100%_-_env(safe-area-inset-top)_-_2px))]",
        )}
      >
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder={t.explore.placeholder}
          aria-label={t.explore.placeholder}
          type="search"
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          className="mw-glass-button text-base sm:text-sm"
        />

        {!q && !categorySlug && categories.length > 0 ? (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {categories.slice(0, QUICK_CATEGORY_COUNT).map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setSearch({ category: category.slug, access, sort, device })}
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
            onClick={() => setFiltersOpen(true)}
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

          <span className="min-w-0 truncate text-xs text-subtle">{activeSummary}</span>
        </div>
      </div>

      <div className="mw-glass hidden lg:sticky lg:top-[4.5rem] lg:z-30 lg:block lg:rounded-2xl lg:p-2">
        <div className="flex items-center gap-3">
          <div className="flex shrink-0 items-center gap-1 rounded-xl bg-elevated/55 p-1">
            {deviceChips.map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setSearch({ q: debounced || undefined, category: categorySlug, access, sort, device: filter.id })}
                className={cn(
                  "h-8 rounded-lg px-3 text-xs font-medium transition-colors",
                  device === filter.id ? "bg-fg text-bg" : "text-muted hover:bg-surface hover:text-fg",
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="relative shrink-0">
            <select
              aria-label="Wallpaper category"
              value={categorySlug ?? ""}
              onChange={(event) => setSearch({ q: debounced || undefined, category: event.target.value || undefined, access, sort, device })}
              className="h-10 min-w-44 appearance-none rounded-xl border border-border/70 bg-elevated/45 pl-3 pr-9 text-sm text-fg outline-none transition-colors hover:bg-elevated focus:border-fg/25"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.slug}>{category.name}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          </div>

          <div className="ml-auto flex min-w-0 items-center gap-1 rounded-xl bg-elevated/55 p-1">
            {sortChips.map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setSearch({ q: debounced || undefined, category: categorySlug, access, sort: filter.id, device })}
                className={cn(
                  "h-8 rounded-lg px-3 text-xs font-medium transition-colors",
                  sort === filter.id ? "bg-fg text-bg" : "text-muted hover:bg-surface hover:text-fg",
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>

          {hasCustomFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/70 text-muted transition-colors hover:bg-elevated hover:text-fg"
              aria-label="Clear filters"
              title="Clear filters"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Phones reach colours from the Filters sheet; desktop shows them inline. */}
      <ColourRow
        className="mt-4 hidden lg:block"
        label={null}
        activeId={colourForQuery(debounced)?.id}
        hrefFor={(colour) => `/app/explore?q=${encodeURIComponent(colour.query)}`}
        onPick={(colour) => {
          setQ(colour.query);
          setDebounced(colour.query);
          setSearch({ q: colour.query, category: categorySlug, access, sort, device: search.device });
        }}
      />

      {shape ? (
        <div className="mt-4 flex lg:mt-5" role="group" aria-label="Wallpaper shape">
          <div className="flex gap-1 rounded-full bg-elevated/70 p-1 ring-1 ring-border/60">
            {shapeChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={shape === chip.id}
                onClick={() => setSearch({ q: debounced || undefined, category: categorySlug, access, sort, device, shape: chip.id })}
                className={cn(
                  "min-h-9 rounded-full px-4 text-sm font-medium transition-colors",
                  shape === chip.id ? "bg-fg text-bg" : "text-muted hover:text-fg",
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-4 lg:mt-5" aria-busy={loading || refreshing}>
        {error ? <ErrorState onRetry={() => load(true)} /> : (loading && items.length === 0) || waitingForPro ? <WallpaperGridSkeleton count={8} /> : kindOnly ? (
          <div className="space-y-10">
            {kindResults.map((entry, index) => (
              <KindResults key={entry.query.kind} query={entry.query} items={entry.items} limit={kindResults.length > 1 ? 6 : undefined} eager={index === 0 ? 3 : 0} />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div>
            <EmptyState title={debounced ? `No wallpapers found for “${debounced}”` : t.explore.empty} />
            {debounced && popular.length > 0 ? (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {popular.slice(0, 6).map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setQ(term);
                      setDebounced(term);
                      setSearch({ q: term, category: undefined, access, sort, device: undefined });
                    }}
                    className="min-h-10 rounded-full bg-elevated px-3.5 text-sm text-muted hover:text-fg"
                  >
                    {term}
                  </button>
                ))}
              </div>
            ) : null}
            <p className="mt-6 text-center text-sm text-muted">
              Can’t find it?{" "}
              <a
                href={debounced ? `/request?topic=${encodeURIComponent(debounced.slice(0, 60))}` : "/request"}
                className="font-medium text-fg underline underline-offset-4"
              >
                Request a wallpaper
              </a>
            </p>
          </div>
        ) : (
          <>
            {kindResults.length > 0 ? (
              <div className="mb-8 space-y-8">
                {kindResults.map((entry) => (
                  <KindResults key={entry.query.kind} query={entry.query} items={entry.items} limit={entry.query.kind === "banner" ? 3 : 4} />
                ))}
              </div>
            ) : null}
            {correctedQuery && debounced ? (
              <div className="mb-4 rounded-xl bg-elevated px-4 py-3">
                <p className="text-sm font-medium text-fg">Showing results for “{correctedQuery}”</p>
                <p className="mt-1 text-xs text-muted">
                  Nothing matched “{debounced}”.{" "}
                  <button
                    type="button"
                    className="text-fg underline underline-offset-2"
                    onClick={() => { setQ(correctedQuery); setSearch({ q: correctedQuery, category: categorySlug, access, sort, device: undefined }); }}
                  >
                    Search “{correctedQuery}” instead
                  </button>
                </p>
              </div>
            ) : showingSuggestions && debounced ? (
              <div className="mb-4 rounded-xl bg-elevated px-4 py-3">
                <p className="text-sm font-medium text-fg">Closest matches for “{debounced}”</p>
                <p className="mt-1 text-xs text-muted">We loosened one part of your search so you still get useful results.</p>
              </div>
            ) : null}
            {shape ? <TabletShapeGrid items={shown} shape={shape} eager={4} /> : <WallpaperGrid items={shown} eager={4} features={trendingFeatures} inserts={inserts} />}
            <InfiniteSentinel disabled={!hasMore || loading || refreshing || showingSuggestions || moreFailed} onLoad={() => load(false)} />
            {moreFailed ? (
              <div className="mt-6 flex flex-col items-center gap-3 text-center" role="status">
                <p className="text-sm text-muted">Couldn’t load more right now.</p>
                <button
                  type="button"
                  onClick={() => load(false)}
                  className="inline-flex h-10 items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg ring-1 ring-border hover:bg-surface"
                >
                  Try again
                </button>
              </div>
            ) : null}
            {hasMore && !showingSuggestions && (loading || refreshing) ? <div className="mt-4"><WallpaperGridSkeleton count={2} /></div> : null}
            {!hasMore || showingSuggestions ? (
              <a
                href={debounced ? `/request?topic=${encodeURIComponent(debounced.slice(0, 60))}` : "/request"}
                className="mx-auto mt-8 flex max-w-md items-center justify-between gap-3 rounded-2xl border border-border/70 bg-elevated/45 px-4 py-3.5 transition-colors hover:bg-elevated"
              >
                <span>
                  <span className="block text-sm font-medium text-fg">Didn’t find what you wanted?</span>
                  <span className="block text-xs text-muted">Tell us and we’ll look at adding it.</span>
                </span>
                <span className="shrink-0 rounded-full bg-fg px-3.5 py-2 text-xs font-semibold text-bg">Request</span>
              </a>
            ) : null}
          </>
        )}
      </div>

      {filtersOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Explore filters">
          <button
            type="button"
            aria-label="Close filters"
            onClick={() => setFiltersOpen(false)}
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
                onClick={() => setFiltersOpen(false)}
                className="mw-glass-button grid size-10 place-items-center rounded-full text-muted"
                aria-label="Close filters"
              >
                <X className="size-4" />
              </button>
            </div>

            <section className="mt-6">
              <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Device</p>
              <div className="flex flex-wrap gap-2">{deviceButtons}</div>
            </section>

            <section className="mt-6">
              <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Sort by</p>
              <div className="flex flex-wrap gap-2">{sortButtons}</div>
            </section>

            {categories.length > 0 ? (
              <section className="mt-6">
                <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">Category</p>
                <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => setSearch({ q: debounced || undefined, category: undefined, access, sort, device })}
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
                      onClick={() => setSearch({ q: debounced || undefined, category: category.slug === categorySlug ? undefined : category.slug, access, sort, device })}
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
                    onClick={() => {
                      setQ(term);
                      setDebounced(term);
                      setSearch({ q: term, category: undefined, access, sort, device: undefined });
                      setFiltersOpen(false);
                    }}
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
                    onClick={() => {
                      setQ(color.query);
                      setDebounced(color.query);
                      setSearch({ q: color.query, category: categorySlug, access, sort, device: undefined });
                      setFiltersOpen(false);
                    }}
                    className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-elevated px-3 text-sm text-muted active:scale-[0.98]"
                  >
                    <span className="size-4 rounded-full border border-white/20 shadow-sm" style={{ backgroundColor: color.swatch }} aria-hidden="true" />
                    {color.label}
                  </button>
                ))}
              </div>
            </section>

            {!debounced && popular.length > 0 ? (
              <section className="mt-6">
                <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">{t.explore.popularSearches}</p>
                <div className="flex flex-wrap gap-2">
                  {popular.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setQ(term);
                        setDebounced(term);
                        setSearch({ q: term, category: categorySlug, access, sort, device: undefined });
                        setFiltersOpen(false);
                      }}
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
                  onClick={clearFilters}
                  className="h-11 flex-1 rounded-full border border-border text-sm font-medium text-muted"
                >
                  Clear
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="h-11 flex-1 rounded-full bg-fg text-sm font-medium text-bg"
              >
                Show wallpapers
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
