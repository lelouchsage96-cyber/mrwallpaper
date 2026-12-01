import { createFileRoute, useRouter } from "@tanstack/react-router";
import { PRIVATE_DOCUMENT_CACHE, PUBLIC_DOCUMENT_CACHE } from "@/lib/cache-headers";
import { useEffect } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { WallpaperGrid } from "@/components/wallpaper-grid";
import { brand } from "@/lib/brand";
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
import { categoryPreview } from "@/lib/media";
import { resolveCuratedCollections } from "@/lib/seo-discovery";

type Search = { q?: string; page?: number };

const CATALOG_DESCRIPTION = `Browse every ${brand.name} collection — motivational, Bible verse, minimal, nature, iPhone, Android, iPad and tablet wallpapers.`;

export const Route = createFileRoute("/wallpapers/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: typeof s.q === "string" && s.q.trim() ? s.q.trim().slice(0, 80) : undefined,
    page: typeof s.page === "number" && s.page > 1 ? Math.floor(s.page) : undefined,
  }),
  loaderDeps: ({ search }) => ({ q: search.q, page: search.page ?? 1 }),
  loader: async ({ deps }) => {
    const page = deps.page ?? 1;
    const [meta, catalog] = await Promise.all([
      getExploreMeta(),
      searchWallpapers({
        data: { sort: "trending", q: deps.q, offset: (page - 1) * PAGE_SIZE, device: "all" },
      }),
    ]);
    return { meta, items: catalog.items, q: deps.q, page, hasMore: catalog.hasMore };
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
      prev: !q && page > 1 ? (page === 2 ? "/wallpapers" : `/wallpapers?page=${page - 1}`) : undefined,
      next: !q && loaderData?.hasMore ? `/wallpapers?page=${page + 1}` : undefined,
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
  const { meta, items, q, page, hasMore } = Route.useLoaderData();
  const curated = resolveCuratedCollections(meta.categories ?? []);
  const prev = page > 1 ? page - 1 : null;
  const next = hasMore ? page + 1 : null;
  const qs = q ? `q=${encodeURIComponent(q)}` : "";
  function href(p: number) {
    const bits = [qs, p > 1 ? `page=${p}` : ""].filter(Boolean);
    return bits.length ? `/wallpapers?${bits.join("&")}` : "/wallpapers";
  }
  return (
    <main className="mx-auto max-w-7xl px-4 pb-20 pt-6">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Wallpapers" }]} />
      <h1 className="mt-6 font-display text-4xl text-fg">
        {q ? `${q} wallpapers` : "Wallpaper collections"}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
        HD and 4K plates for iPhone, Android, iPad and tablets. Pick a collection, then download the original file.
      </p>
      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Collections">
        {(meta.categories ?? []).map((c) => (
          <a
            key={c.id}
            href={`/wallpapers/${c.slug}`}
            className="grid h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg"
          >
            {c.name}
          </a>
        ))}
        <a href="/wallpapers/iphone" className="grid h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg">
          iPhone
        </a>
        <a href="/wallpapers/android" className="grid h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg">
          Android
        </a>
        <a href="/wallpapers/ipad" className="grid h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg">
          iPad
        </a>
        <a href="/wallpapers/tablet" className="grid h-11 place-items-center rounded-full bg-elevated px-4 text-sm text-fg">
          Tablet
        </a>
      </nav>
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
        <h2 className="mb-4 font-display text-2xl text-fg">{q ? "Results" : "Trending"}</h2>
        <WallpaperGrid items={items} eager={4} />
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
    </main>
  );
}
