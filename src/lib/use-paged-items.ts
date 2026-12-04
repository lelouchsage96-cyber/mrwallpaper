import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Infinite scroll over a paged list that the route loader fills with its first
 * page. Resets when the loader data changes (new filter, sort or search) and
 * drops any response that arrives for an older list, so results from a
 * previous filter never get appended to the new one. A failed request stops
 * the automatic loading until `retry` is called, instead of firing again on
 * every render.
 */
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
  const [loaded, setLoaded] = useState(items);
  const [loadedPage, setLoadedPage] = useState(page);
  const [more, setMore] = useState(hasMore);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const busy = useRef(false);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  useEffect(() => {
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

  const retry = useCallback(() => setFailed(false), []);

  return { items: loaded, page: loadedPage, hasMore: more, loading, failed, loadMore, retry };
}
