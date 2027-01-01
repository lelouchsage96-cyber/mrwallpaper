import { createFileRoute, notFound, redirect, useRouter } from "@tanstack/react-router";
import { HOME_PATH } from "@/lib/brand";
import { browsePath } from "@/lib/browse-names";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { useEffect, useMemo } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { SiteFooter } from "@/components/site-footer";
import { WallpaperGrid } from "@/components/wallpaper-grid";
import { t } from "@/lib/i18n/en";
import {
  breadcrumbJsonLd,
  categoryMeta,
  categoryPath,
  collectionPageJsonLd,
  DEVICE_HUBS,
  itemListJsonLd,
  pageHead,
  wallpaperPath,
} from "@/lib/seo";
import { SHELF_PLACES, shareOf } from "@/lib/pro/shelf";
import { mixCards, useShelf } from "@/lib/pro/use-my-pro";
import { getCategoryPage, getSeoRedirect } from "@/lib/server/api";
import { isThinCategoryPage } from "@/lib/seo-discovery";
import { CatalogNav } from "@/components/catalog-nav";
import { catalogHref, parseCatalogSort, type CatalogSort } from "@/lib/catalog-sort";

type Search = { page?: number; sort?: CatalogSort };

const PRIORITY_CATEGORY_HEADINGS: Record<string, string> = {
  motivational: "HD & 4K Motivational Wallpapers for iPhone & Android",
  "bible-verse": "HD & 4K Bible Verse Wallpapers for iPhone & Android",
};

function categoryHeading(slug: string, name: string): string {
  return PRIORITY_CATEGORY_HEADINGS[slug] || `${name} wallpapers`;
}

export const Route = createFileRoute("/wallpapers/$slug")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    page: typeof s.page === "number" && s.page > 1 ? Math.floor(s.page) : undefined,
    sort: parseCatalogSort(s.sort),
  }),
  loaderDeps: ({ search }) => ({ page: search.page ?? 1, sort: search.sort }),
  loader: async ({ params, deps }) => {
    const alias = await getSeoRedirect({ data: { path: `/wallpapers/${params.slug}` } });
    if (alias?.to_path) {
      throw redirect({ href: alias.to_path, statusCode: alias.status || 301 });
    }
    const data = await getCategoryPage({ data: { slug: params.slug, page: deps.page, sort: deps.sort } });
    if (!data.category && !data.hub) throw notFound();
    // The editorial copy is loaded on demand so it is not in the script every
    // page downloads. The loader runs on the server first, so it is still in
    // the HTML search engines read.
    const { CATEGORY_EDITORIAL } = await import("@/lib/category-content");
    return { ...data, editorial: data.category ? (CATEGORY_EDITORIAL[params.slug] ?? null) : null };
  },
  // Public SEO documents are rendered as guests and can be shared at the edge.
  // Signed-in personalization is fetched separately after hydration.
  headers: () => publicDocumentHeaders(),
  staleTime: 30_000,
  head: ({ loaderData, params, match }) => {
    const page = (match.search as Search).page ?? 1;
    // Latest/Popular views are for browsing, not for search results.
    const sorted = Boolean((match.search as Search).sort);
    const name = loaderData?.category?.name ?? loaderData?.hub?.name ?? params.slug;
    const pageBit = page > 1 ? ` – Page ${page}` : "";
    const editorial = loaderData?.editorial;
    const meta = loaderData?.hub
      ? { title: `${loaderData.hub.title}${pageBit}`, description: loaderData.hub.description }
      : categoryMeta({
          name,
          slug: params.slug,
          description: loaderData?.category?.intro || loaderData?.category?.description,
          seoTitle: loaderData?.category?.seoTitle,
          seoDescription: loaderData?.category?.seoDescription || editorial?.metaDescription,
          page,
        });
    const path =
      page > 1
        ? `${categoryPath(params.slug)}?page=${page}`
        : loaderData?.category?.canonicalPath || categoryPath(params.slug);
    const hasMore = Boolean(loaderData?.hasMore);
    const collectionName = categoryHeading(params.slug, name);
    // Judged from the payload already loaded: no extra query. Device hubs are
    // never thin (they span the whole catalogue), so only real categories count.
    const thin =
      Boolean(loaderData?.category) &&
      isThinCategoryPage({ page, itemCount: loaderData?.items.length ?? 0, hasMore });
    return pageHead({
      title: meta.title,
      description: meta.description,
      path,
      robots: thin || sorted ? "noindex" : loaderData?.category?.robots,
      prev: !sorted && page > 1 ? (page === 2 ? categoryPath(params.slug) : `${categoryPath(params.slug)}?page=${page - 1}`) : undefined,
      next: !sorted && hasMore ? `${categoryPath(params.slug)}?page=${page + 1}` : undefined,
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Wallpapers", path: "/wallpapers" },
          { name, path },
        ]),
        collectionPageJsonLd({
          name: `${collectionName}${pageBit}`,
          description: meta.description,
          path,
        }),
        itemListJsonLd({
          name: `${collectionName}${pageBit}`,
          path,
          items: (loaderData?.items ?? []).map((w) => ({
            name: w.title,
            path: wallpaperPath(w.slug || w.id),
          })),
        }),
      ],
    });
  },
  component: HubPage,
});

function HubPage() {
  const router = useRouter();
  const { user, isPending } = useCurrentUserState();
  useEffect(() => {
    if (!isPending && user?.id) void router.invalidate();
  }, [router, isPending, user?.id]);
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const data = Route.useLoaderData();
  const page = search.page ?? 1;
  const sort = search.sort ?? "trending";
  const base = categoryPath(slug);
  const name = data.category?.name ?? data.hub?.name ?? slug;
  const editorial = data.editorial;
  const heading = categoryHeading(slug, name);
  const intro = data.category?.intro || editorial?.intro || data.category?.description || data.hub?.intro || "";
  const shelf = useShelf();
  // A member's early access and Pro wallpapers of this collection, among the free ones.
  const shown = useMemo(() => {
    if (!shelf.member || sort === "popular") return data.items;
    const mine = shelf.find(data.hub ? { device: DEVICE_HUBS[data.hub.slug]?.device } : { category: data.category?.slug, device: "phone" });
    return mixCards(data.items, shareOf(mine, page, !data.hasMore), { places: SHELF_PLACES, rest: !data.hasMore });
  }, [shelf, data, sort, page]);
  const next = data.hasMore ? page + 1 : null;
  const prev = page > 1 ? page - 1 : null;

  return (
    <>
      <DesktopNav />
    <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
      <Breadcrumbs
        items={[
          { name: "Home", href: HOME_PATH },
          { name: "Wallpapers", href: "/wallpapers" },
          { name },
        ]}
      />
      <h1 className="mt-6 font-display text-4xl text-fg">{heading}</h1>
      {intro ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">{intro}</p> : null}

      <CatalogNav
        className="mt-6"
        categories={data.categories ?? []}
        activeSlug={slug}
        sort={sort}
        sortHref={(next) => catalogHref(base, { sort: next })}
        tags={page === 1 ? data.topTags ?? [] : []}
        tagsLabel={`Popular in ${name}`}
        colourCategory={page === 1 ? slug : undefined}
      />

      {shown.length === 0 ? (
        <p className="mt-10 text-sm text-muted">{t.errors.empty}</p>
      ) : (
        <div className="mt-6">
          <WallpaperGrid items={shown} eager={2} />
        </div>
      )}

      <nav className="mt-10 flex items-center gap-4 text-sm" aria-label="Pagination">
        {prev ? (
          <a href={catalogHref(base, { sort, page: prev })} className="text-muted hover:text-fg">
            Previous
          </a>
        ) : (
          <span className="text-subtle">Previous</span>
        )}
        <span className="text-muted">Page {page}</span>
        {next ? (
          <a href={catalogHref(base, { sort, page: next })} className="text-muted hover:text-fg">
            Next
          </a>
        ) : (
          <span className="text-subtle">Next</span>
        )}
        <a href={browsePath(data.category ? slug : undefined)} className="ml-auto text-muted hover:text-fg">
          {data.category ? `All ${name} A to Z` : "Browse A to Z"}
        </a>
      </nav>

      {page === 1 && editorial ? (
        <section className="mt-14 border-t border-border pt-8" aria-labelledby="category-guide-title">
          <div className="max-w-3xl">
            <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">Collection guide</p>
            <h2 id="category-guide-title" className="mt-2 font-display text-3xl text-fg">
              About {name} wallpapers
            </h2>
            <div className="mt-4 space-y-4 text-sm leading-relaxed text-muted sm:text-base">
              {editorial.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </div>

          <nav className="mt-6" aria-label={`Related ${name} wallpaper collections`}>
            <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">Related collections</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {editorial.related.map((item) => (
                <a
                  key={item.slug}
                  href={categoryPath(item.slug)}
                  className="grid h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </nav>
        </section>
      ) : null}
      <SiteFooter />
    </main>
    <BottomNav />
    </>
  );
}
