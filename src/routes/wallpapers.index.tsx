import { createFileRoute, useRouter } from "@tanstack/react-router";
import { PRIVATE_DOCUMENT_CACHE, PUBLIC_DOCUMENT_CACHE } from "@/lib/cache-headers";
import { useEffect } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { SiteFooter } from "@/components/site-footer";
import { WallpaperGrid } from "@/components/wallpaper-grid";
import { brand, HOME_PATH } from "@/lib/brand";
import {
  breadcrumbJsonLd,
  categoryPath,
  collectionPageJsonLd,
  itemListJsonLd,
  pageHead,
  PAGE_SIZE,
  wallpaperPath,
} from "@/lib/seo";
import { getExploreMeta, searchWallpapers } from "@/lib/server/api";
import { searchWallpapersV2 } from "@/lib/server/search-v2";
import { CatalogNav } from "@/components/catalog-nav";
import { CATALOG_SORTS, catalogHref, catalogOrder, parseCatalogSort, type CatalogSort } from "@/lib/catalog-sort";
import { categoryPreview } from "@/lib/media";
import { resolveCuratedCollections } from "@/lib/seo-discovery";

type Search = { q?: string; page?: number; sort?: CatalogSort };

const DEVICE_LINKS = [
  { href: "/wallpapers/iphone", label: "iPhone" },
  { href: "/wallpapers/android", label: "Android" },
  { href: "/wallpapers/ipad", label: "iPad" },
  { href: "/wallpapers/tablet", label: "Tablet" },
];

const CATALOG_DESCRIPTION = `Browse every ${brand.name} collection — motivational, Bible verse, minimal, nature, iPhone, Android, iPad and tablet wallpapers.`;

export const Route = createFileRoute("/wallpapers/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: typeof s.q === "string" && s.q.trim() ? s.q.trim().slice(0, 80) : undefined,
    page: typeof s.page === "number" && s.page > 1 ? Math.floor(s.page) : undefined,
    sort: parseCatalogSort(s.sort),
  }),
  loaderDeps: ({ search }) => ({ q: search.q, page: search.page ?? 1, sort: search.sort }),
  loader: async ({ deps }) => {
    const page = deps.page ?? 1;
    const sort = deps.sort ?? "trending";
    const order = catalogOrder(sort);
    const apiSort = order === "fresh" ? "latest" : order;
    const offset = (page - 1) * PAGE_SIZE;
    const [meta, catalog] = await Promise.all([
      getExploreMeta(),
      // Searches use the ranked search (synonyms, typo correction); browsing uses the plain list.
      deps.q
        ? searchWallpapersV2({ data: { sort: apiSort, q: deps.q, offset, device: "all" } })
        : searchWallpapers({ data: { sort: apiSort, offset, device: "all" } }),
    ]);
    const corrected = (catalog as { correctedQuery?: unknown }).correctedQuery;
    const correctedQuery = typeof corrected === "string" ? corrected : undefined;
    return { meta, items: catalog.items, q: deps.q, sort, page, hasMore: catalog.hasMore, correctedQuery };
  },
  // Public SEO documents are rendered as guests and can be shared at the edge.
  // Signed-in personalization is fetched separately after hydration.
  headers: ({ loaderData }) => ({
    // Search results are noindex and unbounded in number; keep them out of the
    // shared cache and let only the plain catalogue be held at the edge.
    "Cache-Control": loaderData?.q ? PRIVATE_DOCUMENT_CACHE : PUBLIC_DOCUMENT_CACHE,
  }),
  staleTime: 15_000,
  head: ({ loaderData }) => {
    const q = loaderData?.q;
    const page = loaderData?.page ?? 1;
    const sorted = (loaderData?.sort ?? "trending") !== "trending";
    const pageBit = page > 1 ? ` – Page ${page}` : "";
    const path = page > 1 ? `/wallpapers?page=${page}` : "/wallpapers";
    const items = (loaderData?.items ?? []).slice(0, 16).map((w) => ({
      name: w.title,
      path: wallpaperPath(w.slug || w.id),
    }));
    return pageHead({
      title: q
        ? `${q} wallpapers | ${brand.name}${pageBit}`
        : `All Wallpaper Collections | ${brand.name}${pageBit}`,
      description: CATALOG_DESCRIPTION,
      path,
      noindex: Boolean(q),
      // Latest/Popular: crawlable for links, not indexed; canonical stays the default view.
      robots: sorted ? "noindex" : undefined,
      prev: !q && !sorted && page > 1 ? (page === 2 ? "/wallpapers" : `/wallpapers?page=${page - 1}`) : undefined,
      next: !q && !sorted && loaderData?.hasMore ? `/wallpapers?page=${page + 1}` : undefined,
      jsonLd: q
        ? [
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "Wallpapers", path: "/wallpapers" },
            ]),
          ]
        : [
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "Wallpapers", path },
            ]),
            collectionPageJsonLd({
              name: page > 1 ? `Wallpaper collections – Page ${page}` : "Wallpaper collections",
              description: CATALOG_DESCRIPTION,
              path,
            }),
            itemListJsonLd({
              name: page > 1 ? `Wallpaper collections – Page ${page}` : "Wallpaper collections",
              path,
              items,
            }),
          ],
    });
  },
  component: WallpapersIndex,
});

function WallpapersIndex() {
  const router = useRouter();
  const { user, isPending } = useCurrentUserState();
  useEffect(() => {
    if (!isPending && user?.id) void router.invalidate();
  }, [router, isPending, user?.id]);
  const { meta, items, q, page, hasMore, sort, correctedQuery } = Route.useLoaderData();
  const curated = resolveCuratedCollections(meta.categories ?? []);
  const prev = page > 1 ? page - 1 : null;
  const next = hasMore ? page + 1 : null;
  function href(p: number) {
    return catalogHref("/wallpapers", { q, sort, page: p });
  }
  const sortLabel = CATALOG_SORTS.find((option) => option.id === sort)?.label ?? "Trending";
  return (
    <>
      <DesktopNav />
    <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
      <Breadcrumbs items={[{ name: "Home", href: HOME_PATH }, { name: "Wallpapers" }]} />
      <h1 className="mt-6 font-display text-4xl text-fg">
        {q ? `${q} wallpapers` : "Wallpaper collections"}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
        HD and 4K plates for iPhone, Android, iPad and tablets. Pick a collection, then download the original file.
      </p>
      <CatalogNav
        className="mt-6"
        categories={meta.categories ?? []}
        sort={sort}
        sortHref={(next) => catalogHref("/wallpapers", { q, sort: next })}
      />
      <nav className="mt-3 flex flex-wrap gap-2" aria-label="Devices">
        {DEVICE_LINKS.map((d) => (
          <a
            key={d.href}
            href={d.href}
            className="grid h-9 place-items-center rounded-full border border-border px-3.5 text-sm text-muted transition-colors hover:text-fg"
          >
            {d.label}
          </a>
        ))}
      </nav>
      {q && correctedQuery ? (
        <p className="mt-6 rounded-xl bg-elevated px-4 py-3 text-sm text-muted">
          Nothing matched “{q}”. Showing results for{" "}
          <a href={catalogHref("/wallpapers", { q: correctedQuery })} className="text-fg underline underline-offset-2">
            {correctedQuery}
          </a>
          .
        </p>
      ) : null}
      {!q && page === 1 && curated.length > 0 ? (
        <section className="mt-10" aria-labelledby="curated-collections-title">
          <h2 id="curated-collections-title" className="mb-4 font-display text-2xl text-fg">
            Curated collections
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {curated.map(({ category, label, blurb }) => (
              <a
                key={category.slug}
                href={categoryPath(category.slug)}
                className="group relative overflow-hidden rounded-lg bg-elevated ring-1 ring-border"
              >
                <div className="aspect-[4/5] overflow-hidden">
                  <img
                    src={category.coverUrl || categoryPreview(category.slug)}
                    alt={`${label} wallpaper collection`}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/10 to-transparent" aria-hidden="true" />
                <div className="absolute inset-x-0 bottom-0 p-3">
                  <h3 className="font-display text-xl text-on-photo">{label}</h3>
                  <p className="mt-0.5 line-clamp-2 text-xs text-on-photo-muted">{blurb}</p>
                </div>
              </a>
            ))}
          </div>
        </section>
      ) : null}
      <section className="mt-10">
        <h2 className="mb-4 font-display text-2xl text-fg">{q ? "Results" : sortLabel}</h2>
        {items.length > 0 ? (
          <WallpaperGrid items={items} eager={4} />
        ) : (
          <p className="text-sm text-muted">
            Nothing found{q ? ` for “${q}”` : ""}. Try a collection above or a shorter search.
          </p>
        )}
      </section>
      <nav className="mt-10 flex items-center gap-4 text-sm" aria-label="Pagination">
        {prev ? (
          <a href={href(prev)} className="text-muted hover:text-fg">
            Previous
          </a>
        ) : (
          <span className="text-subtle">Previous</span>
        )}
        <span className="text-muted">Page {page}</span>
        {next ? (
          <a href={href(next)} className="text-muted hover:text-fg">
            Next
          </a>
        ) : (
          <span className="text-subtle">Next</span>
        )}
      </nav>
      <SiteFooter />
    </main>
    <BottomNav />
    </>
  );
}
