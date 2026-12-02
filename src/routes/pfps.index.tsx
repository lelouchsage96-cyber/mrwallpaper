import { createFileRoute } from "@tanstack/react-router";
import { PRIVATE_DOCUMENT_CACHE, PUBLIC_DOCUMENT_CACHE } from "@/lib/cache-headers";
import { useEffect, useRef, useState } from "react";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { InfiniteSentinel } from "@/components/lazy";
import { PfpDesktopFilters, PfpMobileFilters, type PfpSort } from "@/components/pfp-desktop-filters";
import { PfpGrid, PfpGridSkeleton } from "@/components/pfp-grid";
import { SiteFooter } from "@/components/site-footer";
import { Input } from "@/components/ui/input";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  itemListJsonLd,
  pageHead,
  pfpPath,
} from "@/lib/seo";
import { getPfpIndex } from "@/lib/server/api";

type Search = { q?: string; sort?: PfpSort; page?: number };

const PFP_TITLE = "PFPs & Profile Pictures | MrWallpaper";
const PFP_DESCRIPTION =
  "Download free aesthetic, anime, dark, minimal, motivational and faith-inspired PFPs and profile pictures from MrWallpaper.";

export const Route = createFileRoute("/pfps/")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    q: typeof search.q === "string" && search.q.trim() ? search.q.trim().slice(0, 80) : undefined,
    sort:
      search.sort === "latest" || search.sort === "downloads" || search.sort === "favorites"
        ? search.sort
        : undefined,
    page: typeof search.page === "number" && search.page > 1 ? Math.floor(search.page) : undefined,
  }),
  loaderDeps: ({ search }) => ({ q: search.q, sort: search.sort ?? "trending", page: search.page ?? 1 }),
  loader: ({ deps }) => getPfpIndex({ data: { q: deps.q, sort: deps.sort, page: deps.page } }),
  headers: ({ loaderData }) => ({
    // Matches the wallpaper catalogue: the browsable index is shared at the
    // edge, search results are not.
    "Cache-Control": loaderData?.q ? PRIVATE_DOCUMENT_CACHE : PUBLIC_DOCUMENT_CACHE,
  }),
  staleTime: 30_000,
  head: ({ loaderData }) => {
    const q = loaderData?.q;
    const sort = loaderData?.sort ?? "trending";
    const page = loaderData?.page ?? 1;
    const pageBit = page > 1 ? ` – Page ${page}` : "";
    const path = page > 1 ? `/pfps?page=${page}` : "/pfps";
    const items = (loaderData?.items ?? []).slice(0, 16).map((item) => ({
      name: item.title,
      path: pfpPath(item.slug || item.id),
    }));
    return pageHead({
      title: q ? `${q} PFPs | MrWallpaper${pageBit}` : `${PFP_TITLE}${pageBit}`,
      description: PFP_DESCRIPTION,
      path,
      noindex: Boolean(q) || sort !== "trending",
      prev:
        !q && sort === "trending" && page > 1
          ? page === 2
            ? "/pfps"
            : `/pfps?page=${page - 1}`
          : undefined,
      next:
        !q && sort === "trending" && loaderData?.hasMore
          ? `/pfps?page=${page + 1}`
          : undefined,
      jsonLd: q
        ? [
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "PFPs", path: "/pfps" },
            ]),
          ]
        : [
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "PFPs", path },
            ]),
            collectionPageJsonLd({
              name: page > 1 ? `PFPs and profile pictures – Page ${page}` : "PFPs and profile pictures",
              description: PFP_DESCRIPTION,
              path,
            }),
            itemListJsonLd({
              name: page > 1 ? `PFP collection – Page ${page}` : "PFP collection",
              path,
              items,
            }),
          ],
    });
  },
  component: PfpIndexPage,
});

function PfpIndexPage() {
  const { categories, items, q, sort, page, hasMore } = Route.useLoaderData();
  const [loadedItems, setLoadedItems] = useState(items);
  const [loadedPage, setLoadedPage] = useState(page);
  const [moreAvailable, setMoreAvailable] = useState(hasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    setLoadedItems(items);
    setLoadedPage(page);
    setMoreAvailable(hasMore);
    setLoadingMore(false);
    busy.current = false;
  }, [hasMore, items, page, q, sort]);

  function loadMore() {
    if (busy.current || !moreAvailable) return;
    busy.current = true;
    setLoadingMore(true);
    const nextPage = loadedPage + 1;

    void getPfpIndex({
      data: {
        q,
        sort,
        page: nextPage,
      },
    })
      .then((res) => {
        setLoadedItems((current) => {
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...res.items.filter((item) => !seen.has(item.id))];
        });
        setLoadedPage(res.page);
        setMoreAvailable(res.hasMore);
      })
      .finally(() => {
        busy.current = false;
        setLoadingMore(false);
      });
  }

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:px-6 lg:pt-5 xl:px-8">
      <h1 className="font-display text-3xl text-fg lg:hidden">PFPs</h1>
      <a
        href="/banners"
        className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-xl bg-elevated px-4 text-sm text-fg ring-1 ring-border transition-colors hover:bg-surface lg:mt-4"
      >
        <span>
          Matching your profile? <span className="text-muted">Get a TikTok banner too.</span>
        </span>
        <span className="shrink-0 font-medium">TikTok banners →</span>
      </a>

      <div className="sticky top-[env(safe-area-inset-top)] z-30 -mx-4 mt-4 border-y border-border/60 bg-bg/94 px-4 py-3 backdrop-blur-xl lg:hidden">
        <form action="/pfps" method="get">
          <Input
            type="search"
            name="q"
            defaultValue={q || ""}
            placeholder="Search PFPs"
            aria-label="Search PFPs"
            className="mw-glass-button text-base sm:text-sm"
          />
          {sort !== "trending" ? <input type="hidden" name="sort" value={sort} /> : null}
        </form>

        <PfpMobileFilters categories={categories} sort={sort} q={q} />
      </div>

      <PfpDesktopFilters categories={categories} sort={sort} />

      <section className="mt-5" aria-label="PFP results">
        {loadedItems.length > 0 ? (
          <>
            <PfpGrid items={loadedItems} eager={6} />
            <InfiniteSentinel
              disabled={!moreAvailable || loadingMore}
              onLoad={loadMore}
            />
            {loadingMore ? (
              <div className="mt-3">
                <PfpGridSkeleton count={4} />
              </div>
            ) : null}
          </>
        ) : (
          <div className="rounded-2xl bg-elevated px-5 py-12 text-center">
            <p className="text-sm text-muted">
              {q ? "No PFPs matched that search yet." : "The PFP library is ready for its first uploads."}
            </p>
          </div>
        )}
      </section>

      <SiteFooter faqHref="/app/faq" />
      </main>
      <BottomNav />
    </>
  );
}
