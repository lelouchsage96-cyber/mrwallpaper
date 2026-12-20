import { createFileRoute } from "@tanstack/react-router";
import { HOME_PATH } from "@/lib/brand";
import { BannerGrid, BannerGridSkeleton } from "@/components/banner-grid";
import { BannerNav } from "@/components/banner-nav";
import { ColourRow } from "@/components/colour-row";
import { BANNER_COLOURS, colourForQuery } from "@/lib/colours";
import { BannerSearch } from "@/components/banner-search";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PagedResultsFooter } from "@/components/pfp-grid";
import { SoftLink } from "@/components/soft-link";
import { SpellingNotice } from "@/components/spelling-notice";
import { SiteFooter } from "@/components/site-footer";
import { PRIVATE_DOCUMENT_CACHE, publicDocumentHeaders } from "@/lib/cache-headers";
import { catalogHref, parseCatalogSort, type CatalogSort } from "@/lib/catalog-sort";
import { bannerPath, breadcrumbJsonLd, collectionPageJsonLd, itemListJsonLd, pageHead } from "@/lib/seo";
import { MIN_INDEXABLE_CATEGORY_SIZE } from "@/lib/seo-discovery";
import { parsePage, parsePfpQuery } from "@/lib/pfp-filters";
import { getBannerIndex } from "@/lib/server/api";
import { usePagedItems } from "@/lib/use-paged-items";

type Search = { q?: string; page?: number; sort?: CatalogSort };

const TITLE = "TikTok Banners – Free Profile Banner Backgrounds | MrWallpaper";
const DESCRIPTION =
  "Free TikTok profile banners: download the full banner for your profile background, or split it into three tiles for a pinned 3-post banner.";

export const Route = createFileRoute("/banners/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: parsePfpQuery(s.q),
    page: parsePage(s.page),
    sort: parseCatalogSort(s.sort),
  }),
  loaderDeps: ({ search }) => ({ q: search.q, page: search.page ?? 1, sort: search.sort }),
  loader: ({ deps }) => getBannerIndex({ data: { q: deps.q, page: deps.page, sort: deps.sort } }),
  // The browsable index is shared at the edge; search results are not.
  headers: ({ loaderData }) =>
    loaderData?.q ? { "Cache-Control": PRIVATE_DOCUMENT_CACHE } : publicDocumentHeaders(),
  staleTime: 30_000,
  head: ({ loaderData, match }) => {
    const page = (match.search as Search).page ?? 1;
    const sorted = Boolean((match.search as Search).sort);
    const q = (match.search as Search).q;
    if (q) {
      return pageHead({
        title: `${q} TikTok Banners | MrWallpaper`,
        description: DESCRIPTION,
        path: "/banners",
        robots: "noindex",
      });
    }
    // Hidden from search until there are enough banners to be worth a visit.
    const thin = (loaderData?.total ?? 0) < MIN_INDEXABLE_CATEGORY_SIZE;
    return pageHead({
      title: page > 1 ? `TikTok Banners – Page ${page} | MrWallpaper` : TITLE,
      description: DESCRIPTION,
      path: page > 1 ? `/banners?page=${page}` : "/banners",
      robots: thin || sorted ? "noindex" : undefined,
      prev: !sorted && page > 1 ? (page === 2 ? "/banners" : `/banners?page=${page - 1}`) : undefined,
      next: !sorted && loaderData?.hasMore ? `/banners?page=${page + 1}` : undefined,
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "TikTok banners", path: "/banners" },
        ]),
        collectionPageJsonLd({ name: "TikTok banners", description: DESCRIPTION, path: "/banners" }),
        itemListJsonLd({
          name: page > 1 ? `TikTok banners – Page ${page}` : "TikTok banners",
          path: page > 1 ? `/banners?page=${page}` : "/banners",
          items: (loaderData?.items ?? []).slice(0, 24).map((item) => ({
            name: item.title,
            path: bannerPath(item.slug || item.id),
          })),
        }),
      ],
    });
  },
  component: BannersPage,
});

function BannersPage() {
  const { items, categories, page, hasMore, sort, q, total, correctedQuery } = Route.useLoaderData();
  const list = usePagedItems({
    items,
    page,
    hasMore,
    fetchPage: (nextPage) => getBannerIndex({ data: { q, sort, page: nextPage } }),
  });
  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:px-6 lg:pt-6 xl:px-8">
        <Breadcrumbs items={[{ name: "Home", href: HOME_PATH }, { name: "TikTok banners" }]} />
        <h1 className="mt-3 font-display text-3xl text-fg sm:mt-4 sm:text-5xl">TikTok banners</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:mt-3 sm:text-base">
          Wide banners for your TikTok profile background.
          <span className="hidden sm:inline">
            {" "}Every banner also downloads as three tiles for a pinned 3-post banner, if your account doesn’t have the
            background option yet.
          </span>
        </p>

        <BannerSearch q={q} sort={sort} />

        <BannerNav categories={categories} sort={sort} q={q} />

        <ColourRow
          className="mt-3 sm:mt-4"
          label="By colour"
          labelClassName="hidden sm:block"
          ariaLabel="TikTok banners by colour"
          colours={BANNER_COLOURS}
          activeId={colourForQuery(q)?.id}
          hrefFor={(colour) => catalogHref("/banners", { sort, q: colour.query })}
          clearHref={catalogHref("/banners", { sort })}
        />

        {q && correctedQuery && list.items.length > 0 ? (
          <SpellingNotice q={q} corrected={correctedQuery} href={catalogHref("/banners", { sort, q: correctedQuery })} />
        ) : null}
        <p className="mt-4 text-sm text-muted empty:hidden sm:mt-6" aria-live="polite">
          {q && correctedQuery && list.items.length > 0 ? null : q ? (
            list.items.length > 0 ? (
              <>Banners matching “<span className="text-fg">{q}</span>”</>
            ) : (
              <>No banners match “<span className="text-fg">{q}</span>” yet. Try a theme above or a shorter word.</>
            )
          ) : total > 0 ? (
            <>{total.toLocaleString("en-US")} {total === 1 ? "banner" : "banners"}</>
          ) : null}
        </p>

        {page > 1 ? (
          <a href={catalogHref("/banners", { sort, q, page: page - 1 })} className="mt-2 inline-flex min-h-11 items-center text-sm text-muted hover:text-fg">
            ← Previous page
          </a>
        ) : null}

        <section className="mt-4" aria-label="Banner results">
          {list.items.length > 0 ? (
            <>
              <BannerGrid items={list.items} eager={3} />
              <PagedResultsFooter
                list={list}
                nextHref={catalogHref("/banners", { sort, q, page: list.page + 1 })}
                skeleton={<BannerGridSkeleton />}
              />
            </>
          ) : q ? (
            <SoftLink
              href={catalogHref("/banners", { sort })}
              className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-medium text-bg"
            >
              Browse all banners
            </SoftLink>
          ) : (
            <p className="rounded-xl bg-elevated px-4 py-6 text-sm text-muted">New banners are on the way. Check back soon.</p>
          )}
        </section>

        {/* Crawlable how-to copy for "how to add a TikTok banner" searches. Kept off search results. */}
        {!q && page === 1 ? (
          <section aria-labelledby="banner-howto" className="mt-14 max-w-3xl">
            <h2 id="banner-howto" className="font-display text-2xl text-fg sm:text-3xl">How to use a TikTok banner</h2>
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted sm:text-base">
              <li>Open a banner above and download it. It’s free, with no sign-in.</li>
              <li>
                If your TikTok profile has the background option, open Edit profile and set the full banner as your
                profile background.
              </li>
              <li>
                If it doesn’t, download the three tiles instead, post them as three videos or photos, and pin all three
                so they line up across the top of your profile as one banner.
              </li>
            </ol>
            <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">
              Want a matching profile picture? Browse{" "}
              <SoftLink href="/pfps" className="font-medium text-fg underline underline-offset-4">
                PFPs
              </SoftLink>{" "}
              in the same styles, for TikTok or any other profile.
            </p>
          </section>
        ) : null}

        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
