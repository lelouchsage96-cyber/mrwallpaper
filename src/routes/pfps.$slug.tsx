import { createFileRoute, notFound } from "@tanstack/react-router";
import { HOME_PATH } from "@/lib/brand";
import { PRIVATE_DOCUMENT_CACHE, publicDocumentHeaders } from "@/lib/cache-headers";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { PfpDesktopFilters, PfpMobileFilters, PfpSearchForm } from "@/components/pfp-desktop-filters";
import { PagedResultsFooter, PfpGrid } from "@/components/pfp-grid";
import { SiteFooter } from "@/components/site-footer";
import { SoftLink } from "@/components/soft-link";
import { SpellingNotice } from "@/components/spelling-notice";
import { parsePage, parsePfpQuery, parsePfpSort, pfpHref, type PfpSort } from "@/lib/pfp-filters";
import { usePagedItems } from "@/lib/use-paged-items";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  itemListJsonLd,
  pageHead,
  pfpCategoryPath,
  pfpPath,
} from "@/lib/seo";
import { getPfpCategoryPage } from "@/lib/server/api";
import { isThinCategoryPage } from "@/lib/seo-discovery";

type Search = { q?: string; sort?: PfpSort; page?: number };

export const Route = createFileRoute("/pfps/$slug")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    q: parsePfpQuery(search.q),
    sort: parsePfpSort(search.sort),
    page: parsePage(search.page),
  }),
  loaderDeps: ({ search }) => ({ q: search.q, sort: search.sort ?? "trending", page: search.page ?? 1 }),
  loader: async ({ params, deps }) => {
    const data = await getPfpCategoryPage({
      data: { slug: params.slug, q: deps.q, sort: deps.sort, page: deps.page },
    });
    if (!data.category) throw notFound();
    return data;
  },
  // A search inside the category is per-visitor, like on /pfps.
  headers: ({ loaderData }) =>
    loaderData?.q ? { "Cache-Control": PRIVATE_DOCUMENT_CACHE } : publicDocumentHeaders(),
  staleTime: 30_000,
  head: ({ loaderData, params, match }) => {
    const search = match.search as Search;
    const sort = search.sort ?? "trending";
    const searched = Boolean(search.q);
    const page = search.page ?? 1;
    const category = loaderData?.category;
    const name = category?.name ?? params.slug;
    const pageBit = page > 1 ? ` – Page ${page}` : "";
    const path = page > 1
      ? `${pfpCategoryPath(params.slug)}?page=${page}`
      : pfpCategoryPath(params.slug);
    const description =
      `Download free ${name.toLowerCase()} PFPs for TikTok, Instagram, Discord and more from MrWallpaper. Square profile pictures, ready to upload.`;

    return pageHead({
      title: `${name} PFPs & Profile Pictures${pageBit} | MrWallpaper`,
      description,
      path,
      noindex: sort !== "trending" || searched,
      // Same thin-page rule as wallpaper categories: several PFP categories
      // hold a single image. Kept reachable, but "noindex, follow".
      robots: isThinCategoryPage({ page, itemCount: loaderData?.items.length ?? 0, hasMore: Boolean(loaderData?.hasMore) })
        ? "noindex"
        : undefined,
      prev:
        sort === "trending" && !searched && page > 1
          ? page === 2
            ? pfpCategoryPath(params.slug)
            : `${pfpCategoryPath(params.slug)}?page=${page - 1}`
          : undefined,
      next:
        sort === "trending" && !searched && loaderData?.hasMore
          ? `${pfpCategoryPath(params.slug)}?page=${page + 1}`
          : undefined,
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "PFPs", path: "/pfps" },
          { name, path },
        ]),
        collectionPageJsonLd({
          name: `${name} PFPs${pageBit}`,
          description,
          path,
        }),
        itemListJsonLd({
          name: `${name} PFPs${pageBit}`,
          path,
          items: (loaderData?.items ?? []).map((item) => ({
            name: item.title,
            path: pfpPath(item.slug || item.id),
          })),
        }),
      ],
    });
  },
  component: PfpCategoryPage,
});

function PfpCategoryPage() {
  const { slug } = Route.useParams();
  const { category, categories, items, q, sort, page, hasMore, correctedQuery } = Route.useLoaderData();
  const list = usePagedItems({
    items,
    page,
    hasMore,
    fetchPage: async (nextPage) => {
      const res = await getPfpCategoryPage({ data: { slug, q, sort, page: nextPage } });
      return { items: res.items, page: res.page, hasMore: res.hasMore };
    },
  });
  // Plain page links stay for visitors without JavaScript and for crawlers;
  // "Previous" only shows when the visit started past page 1.
  const prev = page > 1 ? page - 1 : null;

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:px-6 lg:pt-6 xl:px-8">
      <div className="hidden lg:block">
        <Breadcrumbs
          items={[
            { name: "Home", href: HOME_PATH },
            { name: "PFPs", href: "/pfps" },
            { name: category.name },
          ]}
        />
      </div>

      {/* One h1 for both layouts: the desktop block used to repeat it for mobile. */}
      <div className="max-w-3xl lg:mt-6">
        <p className="hidden text-xs font-medium tracking-[0.18em] text-subtle uppercase lg:block">PFP collection</p>
        <h1 className="font-display text-3xl text-fg lg:mt-2 lg:text-5xl">{category.name} PFPs</h1>
        <p className="mt-3 hidden text-sm leading-relaxed text-muted sm:text-base lg:block">
          Free {category.name.toLowerCase()} profile pictures in square format, ready for TikTok, Instagram, Discord and any other profile.
        </p>
      </div>

      <div className="sticky top-[env(safe-area-inset-top)] z-30 -mx-4 mt-4 border-y border-border/60 bg-bg/94 px-4 py-3 backdrop-blur-xl lg:hidden">
        <PfpSearchForm categorySlug={category.slug} categoryName={category.name} sort={sort} q={q} />
        <PfpMobileFilters categories={categories} categorySlug={category.slug} sort={sort} q={q} />
      </div>

      <PfpDesktopFilters categories={categories} categorySlug={category.slug} sort={sort} q={q} />

      {q && correctedQuery && list.items.length > 0 ? (
        <SpellingNotice q={q} corrected={correctedQuery} href={pfpHref({ category: slug, sort, q: correctedQuery })} />
      ) : q && list.items.length > 0 ? (
        <p className="mt-5 text-sm text-muted" aria-live="polite">
          {category.name} PFPs matching “<span className="text-fg">{q}</span>”
        </p>
      ) : null}

      {prev ? (
        <SoftLink
          href={pfpHref({ category: slug, sort, q, page: prev })}
          className="mt-4 inline-flex min-h-11 items-center text-sm text-muted hover:text-fg lg:mt-5"
        >
          ← Previous page
        </SoftLink>
      ) : null}

      <section className="mt-4 lg:mt-5" aria-label={`${category.name} PFPs`}>
        {list.items.length > 0 ? (
          <>
            <PfpGrid items={list.items} eager={6} />
            <PagedResultsFooter
              list={list}
              nextHref={pfpHref({ category: slug, sort, q, page: list.page + 1 })}
            />
          </>
        ) : (
          <div className="rounded-2xl bg-elevated px-5 py-12 text-center">
            <p className="text-sm text-muted">
              {q ? (
                <>
                  No {category.name.toLowerCase()} PFPs match “<span className="text-fg">{q}</span>”.
                </>
              ) : (
                <>No {category.name.toLowerCase()} PFPs are published yet.</>
              )}
            </p>
            {q ? (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <SoftLink
                  href={pfpHref({ sort, q })}
                  className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-medium text-bg"
                >
                  Search all PFPs
                </SoftLink>
                <SoftLink
                  href={pfpHref({ category: slug, sort })}
                  className="inline-flex h-10 items-center rounded-full bg-surface px-5 text-sm font-medium text-fg ring-1 ring-border"
                >
                  Clear search
                </SoftLink>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <SiteFooter faqHref="/app/faq" />
      </main>
      <BottomNav />
    </>
  );
}
