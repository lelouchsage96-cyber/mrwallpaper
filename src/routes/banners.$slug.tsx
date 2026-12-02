import { createFileRoute, notFound } from "@tanstack/react-router";
import { HOME_PATH } from "@/lib/brand";
import { BannerGrid } from "@/components/banner-grid";
import { BannerNav } from "@/components/banner-nav";
import { BannerSearch } from "@/components/banner-search";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { SiteFooter } from "@/components/site-footer";
import { PUBLIC_DOCUMENT_CACHE } from "@/lib/cache-headers";
import { catalogHref, parseCatalogSort, type CatalogSort } from "@/lib/catalog-sort";
import { bannerCategoryPath, breadcrumbJsonLd, collectionPageJsonLd, pageHead } from "@/lib/seo";
import { MIN_INDEXABLE_CATEGORY_SIZE } from "@/lib/seo-discovery";
import { getBannerCategoryPage } from "@/lib/server/api";

type Search = { page?: number; sort?: CatalogSort };

export const Route = createFileRoute("/banners/$slug")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    page: typeof s.page === "number" && s.page > 1 ? Math.floor(s.page) : undefined,
    sort: parseCatalogSort(s.sort),
  }),
  loaderDeps: ({ search }) => ({ page: search.page ?? 1, sort: search.sort }),
  loader: async ({ params, deps }) => {
    const data = await getBannerCategoryPage({ data: { slug: params.slug, page: deps.page, sort: deps.sort } });
    if (!data.category) throw notFound();
    return data;
  },
  headers: () => ({ "Cache-Control": PUBLIC_DOCUMENT_CACHE }),
  staleTime: 30_000,
  head: ({ loaderData, params, match }) => {
    const name = loaderData?.category?.name ?? params.slug;
    const page = (match.search as Search).page ?? 1;
    const sorted = Boolean((match.search as Search).sort);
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
  const { category, categories, items, page, hasMore, sort } = Route.useLoaderData();
  const { slug } = Route.useParams();
  const name = category?.name ?? slug;
  const base = bannerCategoryPath(slug);
  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
        <Breadcrumbs items={[{ name: "Home", href: HOME_PATH }, { name: "TikTok banners", href: "/banners" }, { name }]} />
        <h1 className="mt-4 font-display text-4xl text-fg sm:text-5xl">{name} TikTok banners</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          Download a banner for your TikTok profile background, or as three tiles for a pinned 3-post banner.
        </p>

        <BannerSearch />

        <BannerNav categories={categories} activeSlug={slug} sort={sort} sortHref={(next) => catalogHref(base, { sort: next })} />

        <section className="mt-6">
          <BannerGrid items={items} eager={3} />
        </section>

        {page > 1 || hasMore ? (
          <nav className="mt-10 flex items-center justify-between text-sm" aria-label="Pagination">
            {page > 1 ? (
              <a href={catalogHref(base, { sort, page: page - 1 })} className="inline-flex min-h-11 items-center text-muted hover:text-fg">
                ← Previous
              </a>
            ) : (
              <span />
            )}
            {hasMore ? (
              <a href={catalogHref(base, { sort, page: page + 1 })} className="inline-flex min-h-11 items-center text-muted hover:text-fg">
                Next →
              </a>
            ) : null}
          </nav>
        ) : null}
        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
