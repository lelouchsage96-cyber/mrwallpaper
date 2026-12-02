import { createFileRoute, notFound } from "@tanstack/react-router";
import { HOME_PATH } from "@/lib/brand";
import { PUBLIC_DOCUMENT_CACHE } from "@/lib/cache-headers";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { PfpDesktopFilters, PfpMobileFilters, type PfpSort } from "@/components/pfp-desktop-filters";
import { PfpGrid } from "@/components/pfp-grid";
import { SiteFooter } from "@/components/site-footer";
import { Input } from "@/components/ui/input";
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

type Search = { sort?: PfpSort; page?: number };

export const Route = createFileRoute("/pfps/$slug")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    sort:
      search.sort === "latest" || search.sort === "downloads" || search.sort === "favorites"
        ? search.sort
        : undefined,
    page: typeof search.page === "number" && search.page > 1 ? Math.floor(search.page) : undefined,
  }),
  loaderDeps: ({ search }) => ({ sort: search.sort ?? "trending", page: search.page ?? 1 }),
  loader: async ({ params, deps }) => {
    const data = await getPfpCategoryPage({
      data: { slug: params.slug, sort: deps.sort, page: deps.page },
    });
    if (!data.category) throw notFound();
    return data;
  },
  headers: () => ({ "Cache-Control": PUBLIC_DOCUMENT_CACHE }),
  staleTime: 30_000,
  head: ({ loaderData, params, match }) => {
    const search = match.search as Search;
    const sort = search.sort ?? "trending";
    const page = search.page ?? 1;
    const category = loaderData?.category;
    const name = category?.name ?? params.slug;
    const pageBit = page > 1 ? ` – Page ${page}` : "";
    const path = page > 1
      ? `${pfpCategoryPath(params.slug)}?page=${page}`
      : pfpCategoryPath(params.slug);
    const description =
      `Download free ${name.toLowerCase()} PFPs and profile pictures from MrWallpaper, with square images ready for social and messaging profiles.`;

    return pageHead({
      title: `${name} PFPs & Profile Pictures${pageBit} | MrWallpaper`,
      description,
      path,
      noindex: sort !== "trending",
      // Same thin-page rule as wallpaper categories: several PFP categories
      // hold a single image. Kept reachable, but "noindex, follow".
      robots: isThinCategoryPage({ page, itemCount: loaderData?.items.length ?? 0, hasMore: Boolean(loaderData?.hasMore) })
        ? "noindex"
        : undefined,
      prev:
        sort === "trending" && page > 1
          ? page === 2
            ? pfpCategoryPath(params.slug)
            : `${pfpCategoryPath(params.slug)}?page=${page - 1}`
          : undefined,
      next:
        sort === "trending" && loaderData?.hasMore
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
  const { category, categories, items, sort, page, hasMore } = Route.useLoaderData();
  const prev = page > 1 ? page - 1 : null;
  const next = hasMore ? page + 1 : null;

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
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
          Free {category.name.toLowerCase()} profile pictures in square format, ready to use across your profiles.
        </p>
      </div>

      <div className="sticky top-[env(safe-area-inset-top)] z-30 -mx-4 mt-4 border-y border-border/60 bg-bg/94 px-4 py-3 backdrop-blur-xl lg:hidden">
        <form action="/pfps" method="get">
          <Input
            type="search"
            name="q"
            placeholder="Search PFPs"
            aria-label="Search PFPs"
            className="mw-glass-button text-base sm:text-sm"
          />
        </form>
        <PfpMobileFilters
          categories={categories}
          categorySlug={category.slug}
          sort={sort}
        />
      </div>

      <PfpDesktopFilters categories={categories} categorySlug={category.slug} sort={sort} />

      <section className="mt-4 lg:mt-5">
        {items.length > 0 ? (
          <PfpGrid items={items} eager={6} />
        ) : (
          <div className="rounded-2xl bg-elevated px-5 py-12 text-center text-sm text-muted">
            No {category.name.toLowerCase()} PFPs are published yet.
          </div>
        )}
      </section>

      {(prev || next) ? (
        <nav className="mt-10 flex items-center gap-4 text-sm" aria-label="Pagination">
          {prev ? (
            <a
              href={
                prev === 1
                  ? sort === "trending"
                    ? `/pfps/${slug}`
                    : `/pfps/${slug}?sort=${sort}`
                  : `/pfps/${slug}?page=${prev}${sort === "trending" ? "" : `&sort=${sort}`}`
              }
              className="text-muted hover:text-fg"
            >
              Previous
            </a>
          ) : (
            <span className="text-subtle">Previous</span>
          )}
          <span className="text-muted">Page {page}</span>
          {next ? (
            <a
              href={`/pfps/${slug}?page=${next}${sort === "trending" ? "" : `&sort=${sort}`}`}
              className="text-muted hover:text-fg"
            >
              Next
            </a>
          ) : (
            <span className="text-subtle">Next</span>
          )}
        </nav>
      ) : null}

      <SiteFooter faqHref="/app/faq" />
      </main>
      <BottomNav />
    </>
  );
}
