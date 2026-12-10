import { createFileRoute } from "@tanstack/react-router";
import { PRIVATE_DOCUMENT_CACHE, publicDocumentHeaders } from "@/lib/cache-headers";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { PfpDesktopFilters, PfpMobileFilters, PfpSearchForm } from "@/components/pfp-desktop-filters";
import { PfpGrid, PagedResultsFooter } from "@/components/pfp-grid";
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
  pfpPath,
} from "@/lib/seo";
import { getPfpIndex } from "@/lib/server/api";

type Search = { q?: string; sort?: PfpSort; page?: number };

const PFP_TITLE = "PFPs & Profile Pictures for TikTok, Instagram & Discord | MrWallpaper";
const PFP_DESCRIPTION =
  "Free PFPs and profile pictures for any profile: TikTok, Instagram, Discord, X and more. Aesthetic, anime, dark, minimal, motivational and faith-inspired.";

export const Route = createFileRoute("/pfps/")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    q: parsePfpQuery(search.q),
    sort: parsePfpSort(search.sort),
    page: parsePage(search.page),
  }),
  loaderDeps: ({ search }) => ({ q: search.q, sort: search.sort ?? "trending", page: search.page ?? 1 }),
  loader: ({ deps }) => getPfpIndex({ data: { q: deps.q, sort: deps.sort, page: deps.page } }),
  // Matches the wallpaper catalogue: the browsable index is shared at the
  // edge, search results are not.
  headers: ({ loaderData }) =>
    loaderData?.q ? { "Cache-Control": PRIVATE_DOCUMENT_CACHE } : publicDocumentHeaders(),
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
  const { categories, items, q, sort, page, hasMore, correctedQuery } = Route.useLoaderData();
  const list = usePagedItems({
    items,
    page,
    hasMore,
    fetchPage: (nextPage) => getPfpIndex({ data: { q, sort, page: nextPage } }),
  });

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:px-6 lg:pt-5 xl:px-8">
      {/* One h1 for both layouts, like the PFP category pages. Desktop had none. */}
      <div className="max-w-3xl lg:mt-6">
        <p className="hidden text-xs font-medium tracking-[0.18em] text-subtle uppercase lg:block">PFP collection</p>
        <h1 className="font-display text-3xl text-fg lg:mt-2 lg:text-5xl">PFPs & profile pictures</h1>
        <p className="mt-3 hidden text-sm leading-relaxed text-muted sm:text-base lg:block">
          Free square profile pictures for any profile: TikTok, Instagram, Discord, X, WhatsApp and more.
        </p>
      </div>
      <SoftLink
        href="/banners"
        className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-xl bg-elevated px-4 text-sm text-fg ring-1 ring-border transition-colors hover:bg-surface lg:mt-4"
      >
        <span className="min-w-0">
          Matching your profile? <span className="text-muted">Get a TikTok banner too.</span>
        </span>
        <span className="shrink-0 font-medium">TikTok banners →</span>
      </SoftLink>

      <div className="sticky top-[env(safe-area-inset-top)] z-30 -mx-4 mt-4 border-y border-border/60 bg-bg/94 px-4 py-3 backdrop-blur-xl lg:hidden">
        <PfpSearchForm sort={sort} q={q} />
        <PfpMobileFilters categories={categories} sort={sort} q={q} />
      </div>

      <PfpDesktopFilters categories={categories} sort={sort} q={q} />

      {q && correctedQuery && list.items.length > 0 ? (
        <SpellingNotice q={q} corrected={correctedQuery} href={pfpHref({ sort, q: correctedQuery })} />
      ) : q && list.items.length > 0 ? (
        <p className="mt-5 text-sm text-muted" aria-live="polite">
          PFPs matching “<span className="text-fg">{q}</span>”
        </p>
      ) : null}

      <section className="mt-5" aria-label="PFP results">
        {list.items.length > 0 ? (
          <>
            <PfpGrid items={list.items} eager={6} />
            <PagedResultsFooter list={list} nextHref={pfpHref({ sort, q, page: list.page + 1 })} />
          </>
        ) : (
          <div className="rounded-2xl bg-elevated px-5 py-12 text-center">
            <p className="text-sm text-muted">
              {q ? (
                <>No PFPs match “<span className="text-fg">{q}</span>” yet. Try a shorter word or another category.</>
              ) : (
                "The PFP library is ready for its first uploads."
              )}
            </p>
            {q ? (
              <SoftLink
                href={pfpHref({ sort })}
                className="mt-4 inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-medium text-bg"
              >
                Browse all PFPs
              </SoftLink>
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
