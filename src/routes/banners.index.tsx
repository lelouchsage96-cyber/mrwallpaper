import { createFileRoute } from "@tanstack/react-router";
import { BannerGrid } from "@/components/banner-grid";
import { BannerNav } from "@/components/banner-nav";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { SiteFooter } from "@/components/site-footer";
import { PUBLIC_DOCUMENT_CACHE } from "@/lib/cache-headers";
import { catalogHref, parseCatalogSort, type CatalogSort } from "@/lib/catalog-sort";
import { collectionPageJsonLd, pageHead } from "@/lib/seo";
import { MIN_INDEXABLE_CATEGORY_SIZE } from "@/lib/seo-discovery";
import { getBannerIndex } from "@/lib/server/api";

type Search = { page?: number; sort?: CatalogSort };

const TITLE = "TikTok Banners – Free Profile Backgrounds | MrWallpaper";
const DESCRIPTION =
  "Free TikTok profile banners: download the full banner for your profile background, or split it into three tiles for a pinned 3-post banner.";

export const Route = createFileRoute("/banners/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    page: typeof s.page === "number" && s.page > 1 ? Math.floor(s.page) : undefined,
    sort: parseCatalogSort(s.sort),
  }),
  loaderDeps: ({ search }) => ({ page: search.page ?? 1, sort: search.sort }),
  loader: ({ deps }) => getBannerIndex({ data: { page: deps.page, sort: deps.sort } }),
  headers: () => ({ "Cache-Control": PUBLIC_DOCUMENT_CACHE }),
  staleTime: 30_000,
  head: ({ loaderData, match }) => {
    const page = (match.search as Search).page ?? 1;
    const sorted = Boolean((match.search as Search).sort);
    // Hidden from search until there are enough banners to be worth a visit.
    const thin = (loaderData?.total ?? 0) < MIN_INDEXABLE_CATEGORY_SIZE;
    return pageHead({
      title: page > 1 ? `TikTok Banners – Page ${page} | MrWallpaper` : TITLE,
      description: DESCRIPTION,
      path: page > 1 ? `/banners?page=${page}` : "/banners",
      robots: thin || sorted ? "noindex" : undefined,
      prev: !sorted && page > 1 ? (page === 2 ? "/banners" : `/banners?page=${page - 1}`) : undefined,
      next: !sorted && loaderData?.hasMore ? `/banners?page=${page + 1}` : undefined,
      jsonLd: [collectionPageJsonLd({ name: "TikTok banners", description: DESCRIPTION, path: "/banners" })],
    });
  },
  component: BannersPage,
});

function BannersPage() {
  const { items, categories, page, hasMore, sort } = Route.useLoaderData();
  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
        <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "TikTok banners" }]} />
        <h1 className="mt-4 font-display text-4xl text-fg sm:text-5xl">TikTok banners</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          Wide banners for your TikTok profile background. Every banner also downloads as three tiles for a pinned
          3-post banner, if your account doesn’t have the background option yet.
        </p>

        <BannerNav categories={categories} sort={sort} sortHref={(next) => catalogHref("/banners", { sort: next })} />

        <section className="mt-6">
          {items.length > 0 ? (
            <BannerGrid items={items} eager={3} />
          ) : (
            <p className="rounded-xl bg-elevated px-4 py-6 text-sm text-muted">New banners are on the way. Check back soon.</p>
          )}
        </section>

        {page > 1 || hasMore ? (
          <nav className="mt-10 flex items-center justify-between text-sm" aria-label="Pagination">
            {page > 1 ? (
              <a href={catalogHref("/banners", { sort, page: page - 1 })} className="inline-flex min-h-11 items-center text-muted hover:text-fg">
                ← Previous
              </a>
            ) : (
              <span />
            )}
            {hasMore ? (
              <a href={catalogHref("/banners", { sort, page: page + 1 })} className="inline-flex min-h-11 items-center text-muted hover:text-fg">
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
