import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Infinite scroll over a paged list that the route loader fills with its first
 * page. Resets when the loader data changes (new filter, sort or search) and
 * drops any response that arrives for an older list, so results from a
 * previous filter never get appended to the new one. A failed request stops
 * the automatic loading until `retry` is called, instead of firing again on
 * every render.
 */
type Saved = { firstId: string | undefined; items: unknown[]; page: number; hasMore: boolean };

/**
 * Pages already loaded, per list address, for this tab only. Coming back to a
 * list (Back from a wallpaper, banner or PFP) shows every page you had scrolled
 * through, so the scroll position lands where you left it instead of near the
 * end of a shorter list.
 */
const savedLists = new Map<string, Saved>();
const MAX_SAVED_LISTS = 12;

function listKey(): string | null {
  if (typeof window === "undefined") return null;
  return window.location.pathname + window.location.search;
}

export function usePagedItems<T extends { id: string }>({
  items,
  page,
  hasMore,
  fetchPage,
}: {
  items: T[];
  page: number;
  hasMore: boolean;
  fetchPage: (page: number) => Promise<{ items: T[]; page: number; hasMore: boolean }>;
}) {
  // Restore only when the saved list starts with the same first item, so a
  // list that changed since (new uploads, another sort) starts fresh.
  const [restored] = useState(() => {
    const key = listKey();
    const saved = key ? savedLists.get(key) : undefined;
    return saved && saved.firstId === items[0]?.id && saved.page > page ? { key: key!, saved } : null;
  });
  const [loaded, setLoaded] = useState<T[]>(restored ? (restored.saved.items as T[]) : items);
  const [loadedPage, setLoadedPage] = useState(restored ? restored.saved.page : page);
  const [more, setMore] = useState(restored ? restored.saved.hasMore : hasMore);
  const skipReset = useRef(Boolean(restored));
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const busy = useRef(false);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  useEffect(() => {
    if (skipReset.current) {
      skipReset.current = false;
      return;
    }
    // The same first page again (the route refreshed its data when you came
    // back): keep the pages already loaded below it.
    if (loadedRef.current.length > items.length && items.every((item, i) => loadedRef.current[i]?.id === item.id)) return;
    generation.current += 1;
    busy.current = false;
    setLoaded(items);
    setLoadedPage(page);
    setMore(hasMore);
    setLoading(false);
    setFailed(false);
  }, [items, page, hasMore]);

  const loadMore = useCallback(() => {
    if (busy.current || !more || failed) return;
    busy.current = true;
    setLoading(true);
    const gen = generation.current;
    fetchRef
      .current(loadedPage + 1)
      .then((res) => {
        if (gen !== generation.current) return;
        setLoaded((current) => {
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...res.items.filter((item) => !seen.has(item.id))];
        });
        setLoadedPage(res.page);
        setMore(res.hasMore && res.items.length > 0);
      })
      .catch(() => {
        if (gen === generation.current) setFailed(true);
      })
      .finally(() => {
        if (gen !== generation.current) return;
        busy.current = false;
        setLoading(false);
      });
  }, [failed, loadedPage, more]);

  useEffect(() => {
    // Remember the list only once more than its first page is loaded.
    const key = listKey();
    if (!key || loadedPage <= page) return;
    savedLists.delete(key);
    savedLists.set(key, { firstId: items[0]?.id, items: loaded, page: loadedPage, hasMore: more });
    if (savedLists.size > MAX_SAVED_LISTS) savedLists.delete(savedLists.keys().next().value!);
  }, [loaded, loadedPage, more]);

  const retry = useCallback(() => setFailed(false), []);

  return { items: loaded, page: loadedPage, hasMore: more, loading, failed, loadMore, retry };
}
