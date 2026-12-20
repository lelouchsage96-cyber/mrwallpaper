import { createFileRoute, notFound } from "@tanstack/react-router";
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
import { bannerCategoryPath, breadcrumbJsonLd, collectionPageJsonLd, pageHead } from "@/lib/seo";
import { MIN_INDEXABLE_CATEGORY_SIZE } from "@/lib/seo-discovery";
import { parsePage, parsePfpQuery } from "@/lib/pfp-filters";
import { getBannerCategoryPage } from "@/lib/server/api";
import { usePagedItems } from "@/lib/use-paged-items";

type Search = { q?: string; page?: number; sort?: CatalogSort };

export const Route = createFileRoute("/banners/$slug")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: parsePfpQuery(s.q),
    page: parsePage(s.page),
    sort: parseCatalogSort(s.sort),
  }),
  loaderDeps: ({ search }) => ({ q: search.q, page: search.page ?? 1, sort: search.sort }),
  loader: async ({ params, deps }) => {
    const data = await getBannerCategoryPage({
      data: { slug: params.slug, q: deps.q, page: deps.page, sort: deps.sort },
    });
    if (!data.category) throw notFound();
    return data;
  },
  // A search inside the theme is per-visitor; the plain theme page is shared.
  headers: ({ loaderData }) =>
    loaderData?.q ? { "Cache-Control": PRIVATE_DOCUMENT_CACHE } : publicDocumentHeaders(),
  staleTime: 30_000,
  head: ({ loaderData, params, match }) => {
    const name = loaderData?.category?.name ?? params.slug;
    const page = (match.search as Search).page ?? 1;
    const sorted = Boolean((match.search as Search).sort) || Boolean((match.search as Search).q);
    const thin = (loaderData?.total ?? 0) < MIN_INDEXABLE_CATEGORY_SIZE;
    const path = bannerCategoryPath(params.slug);
    const description = `Free ${name.toLowerCase()} TikTok banners. Download the full banner for your profile background or as three tiles for a pinned 3-post banner.`;
    return pageHead({
      title: `${name} TikTok Banners${page > 1 ? ` – Page ${page}` : ""} | MrWallpaper`,
      description,
      path: page > 1 ? `${path}?page=${page}` : path,
      robots: thin || sorted ? "noindex" : loaderData?.category?.robots,
      prev: !sorted && page > 1 ? (page === 2 ? path : `${path}?page=${page - 1}`) : undefined,
      next: !sorted && loaderData?.hasMore ? `${path}?page=${page + 1}` : undefined,
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "TikTok banners", path: "/banners" },
          { name, path },
        ]),
        collectionPageJsonLd({ name: `${name} TikTok banners`, description, path }),
      ],
    });
  },
  component: BannerCategoryPage,
});

function BannerCategoryPage() {
  const { category, categories, items, page, hasMore, sort, q, total, correctedQuery } = Route.useLoaderData();
  const { slug } = Route.useParams();
  const name = category?.name ?? slug;
  const base = bannerCategoryPath(slug);
  const list = usePagedItems({
    items,
    page,
    hasMore,
    fetchPage: async (nextPage) => {
      const res = await getBannerCategoryPage({ data: { slug, q, sort, page: nextPage } });
      return { items: res.items, page: res.page, hasMore: res.hasMore };
    },
  });
  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:px-6 lg:pt-6 xl:px-8">
        <Breadcrumbs items={[{ name: "Home", href: HOME_PATH }, { name: "TikTok banners", href: "/banners" }, { name }]} />
        <h1 className="mt-3 font-display text-3xl text-fg sm:mt-4 sm:text-5xl">{name} TikTok banners</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:mt-3 sm:text-base">
          Download a banner for your TikTok profile background, or as three tiles for a pinned 3-post banner.
        </p>

        <BannerSearch q={q} path={base} sort={sort} themeName={name} />

        <BannerNav categories={categories} activeSlug={slug} sort={sort} q={q} />

        <ColourRow
          className="mt-3 sm:mt-4"
          label="By colour"
          labelClassName="hidden sm:block"
          ariaLabel="TikTok banners by colour"
          colours={BANNER_COLOURS}
          activeId={colourForQuery(q)?.id}
          hrefFor={(colour) => catalogHref(base, { sort, q: colour.query })}
          clearHref={catalogHref(base, { sort })}
        />

        {q && correctedQuery && list.items.length > 0 ? (
          <SpellingNotice q={q} corrected={correctedQuery} href={catalogHref(base, { sort, q: correctedQuery })} />
        ) : null}
        <p className="mt-4 text-sm text-muted empty:hidden sm:mt-6" aria-live="polite">
          {q && correctedQuery && list.items.length > 0 ? null : q ? (
            list.items.length > 0 ? (
              <>{name} banners matching “<span className="text-fg">{q}</span>”</>
            ) : (
              <>No {name.toLowerCase()} banners match “<span className="text-fg">{q}</span>”.</>
            )
          ) : total > 0 ? (
            <>{total.toLocaleString("en-US")} {total === 1 ? "banner" : "banners"}</>
          ) : null}
        </p>

        {page > 1 ? (
          <a href={catalogHref(base, { sort, q, page: page - 1 })} className="mt-2 inline-flex min-h-11 items-center text-sm text-muted hover:text-fg">
            ← Previous page
          </a>
        ) : null}

        <section className="mt-4" aria-label={`${name} banners`}>
          {list.items.length > 0 ? (
            <>
              <BannerGrid items={list.items} eager={3} />
              <PagedResultsFooter
                list={list}
                nextHref={catalogHref(base, { sort, q, page: list.page + 1 })}
                skeleton={<BannerGridSkeleton />}
              />
            </>
          ) : q ? (
            <div className="flex flex-wrap gap-2">
              <SoftLink
                href={catalogHref("/banners", { sort, q })}
                className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-medium text-bg"
              >
                Search all banners
              </SoftLink>
              <SoftLink
                href={catalogHref(base, { sort })}
                className="inline-flex h-10 items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg ring-1 ring-border"
              >
                Clear search
              </SoftLink>
            </div>
          ) : (
            <p className="rounded-xl bg-elevated px-4 py-6 text-sm text-muted">New {name.toLowerCase()} banners are on the way.</p>
          )}
        </section>

        <p className="mt-12 max-w-3xl text-sm leading-relaxed text-muted sm:text-base">
          Pair it with a matching profile picture from our{" "}
          <SoftLink href="/pfps" className="font-medium text-fg underline underline-offset-4">
            PFPs
          </SoftLink>
          , or see{" "}
          <SoftLink href="/banners" className="font-medium text-fg underline underline-offset-4">
            all TikTok banners
          </SoftLink>
          .
        </p>

        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
