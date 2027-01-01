import { createFileRoute, redirect, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { PRIVATE_DOCUMENT_CACHE, publicDocumentHeaders } from "@/lib/cache-headers";
import { useEffect, useMemo, useRef } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { nextPageTile, proInserts, teased } from "@/components/pro-tile";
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
import { getBannerIndex, getExploreMeta, getPfpIndex, searchWallpapers } from "@/lib/server/api";
import { KindResults } from "@/components/other-kinds";
import { kindQueryHref, parseKindQuery } from "@/lib/search-kind";
import { SHELF_PLACES, shareOf } from "@/lib/pro/shelf";
import { mixCards, useShelf } from "@/lib/pro/use-my-pro";
import { getProTeasers } from "@/lib/server/pro";
import { searchWallpapersV2 } from "@/lib/server/search-v2";
import { CatalogSearchBox } from "@/components/catalog-search-box";
import { rememberSearch } from "@/lib/recent-searches";
import {
  CATALOG_DEVICES,
  catalogHref,
  catalogOrder,
  catalogSortOptions,
  parseCatalogCategory,
  parseCatalogDevice,
  parseCatalogSort,
  type CatalogDevice,
  type CatalogSort,
} from "@/lib/catalog-sort";
import { cn } from "@/lib/utils";
import { ColourRow } from "@/components/colour-row";
import { colourForQuery } from "@/lib/colours";
import type { Category, WallpaperCard } from "@/lib/types";
import { categoryPreview } from "@/lib/media";
import { fallBackToThumbnail, sharpThumb } from "@/lib/wallpaper-card-media";
import { resolveCuratedCollections } from "@/lib/seo-discovery";
import { parsePfpQuery } from "@/lib/pfp-filters";

type Search = { q?: string; page?: number; sort?: CatalogSort; category?: string; device?: CatalogDevice };

type Filters = { q?: string; category?: string; device?: CatalogDevice; sort?: CatalogSort };

const DEVICE_LINKS = [
  { href: "/wallpapers/iphone", label: "iPhone" },
  { href: "/wallpapers/android", label: "Android" },
  { href: "/wallpapers/ipad", label: "iPad" },
  { href: "/wallpapers/tablet", label: "Tablet" },
];

const CATALOG_DESCRIPTION = `Browse every ${brand.name} collection — motivational, Bible verse, minimal, nature, iPhone, Android, iPad and tablet wallpapers.`;

export const Route = createFileRoute("/wallpapers/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: parsePfpQuery(s.q),
    page: typeof s.page === "number" && s.page > 1 ? Math.floor(s.page) : undefined,
    sort: parseCatalogSort(s.sort),
    category: parseCatalogCategory(s.category),
    device: parseCatalogDevice(s.device),
  }),
  loaderDeps: ({ search }) => ({
    q: search.q,
    page: search.page ?? 1,
    sort: search.sort,
    category: search.category,
    device: search.device,
  }),
  loader: async ({ deps }) => {
    // "tiktok banner" or "anime pfp" typed into wallpaper search: those have
    // their own pages, and wallpaper search would only say "Nothing found".
    const kindQuery = parseKindQuery(deps.q);
    if (kindQuery) throw redirect({ href: kindQueryHref(kindQuery), replace: true, statusCode: 302 });
    const page = deps.page ?? 1;
    const sort = deps.sort ?? "trending";
    const order = catalogOrder(sort);
    const apiSort = order === "fresh" ? "latest" : order;
    const offset = (page - 1) * PAGE_SIZE;
    // Pro designs only sit on the plain first page: a search or filter shows exactly what was asked for.
    const plain = page === 1 && sort === "trending" && !deps.q && !deps.category && !deps.device;
    const [meta, pro] = await Promise.all([getExploreMeta(), plain ? getProTeasers().catch(() => null) : null]);
    // An unknown collection is dropped rather than returning an empty page.
    const category = (meta.categories ?? []).find((c: Category) => c.slug === deps.category)?.slug;
    const device = deps.device ?? "all";
    // Searches use the ranked search (synonyms, typo correction); browsing uses the plain list.
    const catalog = deps.q
      ? await searchWallpapersV2({
          data: {
            sort: apiSort,
            q: deps.q,
            offset,
            device,
            categorySlug: category,
            // "Newest" and "Popular" re-order every match; the default keeps relevance.
            order: sort === "trending" ? "relevance" : "sort",
          },
        })
      : await searchWallpapers({ data: { sort: apiSort, offset, device, categorySlug: category } });
    const corrected = (catalog as { correctedQuery?: unknown }).correctedQuery;
    const correctedQuery = typeof corrected === "string" ? corrected : undefined;
    // Nothing here: a banner or PFP may still match every word.
    const others = { banners: [] as WallpaperCard[], pfps: [] as WallpaperCard[] };
    if (deps.q && page === 1 && (catalog.items.length === 0 || correctedQuery)) {
      const data = { q: deps.q, page: 1 };
      const [banners, pfps] = await Promise.all([
        getBannerIndex({ data }).catch(() => null),
        getPfpIndex({ data }).catch(() => null),
      ]);
      if (banners && !banners.relaxed && !banners.correctedQuery) others.banners = banners.items;
      if (pfps && !pfps.relaxed && !pfps.correctedQuery) others.pfps = pfps.items;
    }
    return {
      meta,
      pro,
      others,
      items: catalog.items as WallpaperCard[],
      q: deps.q,
      category,
      device: deps.device,
      sort,
      page,
      hasMore: catalog.hasMore,
      correctedQuery,
    };
  },
  // Public SEO documents are rendered as guests and can be shared at the edge.
  // Signed-in personalization is fetched separately after hydration.
  // Search results are noindex and unbounded in number; keep them out of the
  // shared cache and let only the plain catalogue be held at the edge.
  headers: ({ loaderData }) =>
    loaderData?.q ? { "Cache-Control": PRIVATE_DOCUMENT_CACHE } : publicDocumentHeaders(),
  // Category and device filters without a search are a bounded set of views,
  // so they stay cacheable; they are noindex below.
  staleTime: 15_000,
  head: ({ loaderData }) => {
    const q = loaderData?.q;
    const page = loaderData?.page ?? 1;
    const sorted = (loaderData?.sort ?? "trending") !== "trending";
    const filtered = Boolean(loaderData?.category || loaderData?.device);
    const categoryName = (loaderData?.meta.categories ?? []).find((c: Category) => c.slug === loaderData?.category)?.name;
    const pageBit = page > 1 ? ` – Page ${page}` : "";
    // A filtered view points search engines at its plain equivalent: the
    // collection page for a collection filter, otherwise the catalogue.
    const path = loaderData?.category && !q
      ? categoryPath(loaderData.category)
      : page > 1 && !filtered
        ? `/wallpapers?page=${page}`
        : "/wallpapers";
    const items = (loaderData?.items ?? []).slice(0, 16).map((w: WallpaperCard) => ({
      name: w.title,
      path: wallpaperPath(w.slug || w.id),
    }));
    const subject = q ? `${q} wallpapers` : categoryName ? `${categoryName} wallpapers` : "All Wallpaper Collections";
    return pageHead({
      title: `${subject}${loaderData?.device ? ` for ${loaderData.device === "phone" ? "Phone" : "Tablet"}` : ""} | ${brand.name}${pageBit}`,
      description: CATALOG_DESCRIPTION,
      path,
      noindex: Boolean(q),
      // Sorted and filtered views: crawlable for links, not indexed.
      robots: sorted || filtered ? "noindex" : undefined,
      prev: !q && !sorted && !filtered && page > 1 ? (page === 2 ? "/wallpapers" : `/wallpapers?page=${page - 1}`) : undefined,
      next: !q && !sorted && !filtered && loaderData?.hasMore ? `/wallpapers?page=${page + 1}` : undefined,
      jsonLd: q || filtered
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
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  useEffect(() => {
    if (!isPending && user?.id) void router.invalidate();
  }, [router, isPending, user?.id]);
  const data = Route.useLoaderData();
  const { meta, q, page, hasMore, sort, correctedQuery } = data;
  const items: WallpaperCard[] = data.items;
  const category: string | undefined = data.category;
  const device: CatalogDevice | undefined = data.device;
  const categories: Category[] = meta.categories ?? [];
  const categoryName = categories.find((c) => c.slug === category)?.name;
  const curated = resolveCuratedCollections(categories);
  // Build links and changes from the URL, not the loaded results: during a
  // navigation the URL is already current while the results still lag, and a
  // quick second change would otherwise drop the first.
  // `location` updates as soon as a navigation starts; the route's own search
  // only once its loader has finished.
  const search = useRouterState({ select: (state) => state.location.search }) as unknown as Record<string, unknown>;
  const filters: Filters = {
    q: parsePfpQuery(search.q),
    category: parseCatalogCategory(search.category),
    device: parseCatalogDevice(search.device),
    sort: parseCatalogSort(search.sort) ?? "trending",
  };
  const anyFilter = Boolean(q || category || device || sort !== "trending");
  const formRef = useRef<HTMLFormElement>(null);
  // Phones only: after a search or filter the controls fold behind "Filters",
  // so the wallpapers are on the first screen. A checkbox, so it opens before
  // JavaScript loads and nothing jumps when it does.
  const filtersToggleRef = useRef<HTMLInputElement>(null);

  function hrefWith(next: Partial<Filters>, nextPage?: number) {
    return catalogHref("/wallpapers", { ...filters, ...next, page: nextPage });
  }

  function go(next: Partial<Filters>) {
    // Any change of filter starts again at page 1.
    if (filtersToggleRef.current) filtersToggleRef.current.checked = false;
    const merged = { ...filters, ...next };
    void navigate({
      to: "/wallpapers",
      search: {
        q: merged.q || undefined,
        category: merged.category || undefined,
        device: merged.device || undefined,
        sort: merged.sort && merged.sort !== "trending" ? merged.sort : undefined,
      },
    });
  }

  const prev = page > 1 ? page - 1 : null;
  const next = hasMore ? page + 1 : null;
  const shelf = useShelf();
  const inserts = shelf.member ? [] : proInserts(data.pro, { free: 4, locked: [9, 16] });
  // Six more on each page for a member, which fills whole rows with the 24 free ones.
  const shown = useMemo(() => {
    if (!shelf.member || sort === "popular") return items;
    const mine = shelf.find({ q: data.correctedQuery ?? q, category, device }, teased(data.pro, ["free", 0, 1]));
    const places = data.pro ? [4, 10, 18, 22, 26, 29] : SHELF_PLACES;
    return mixCards(items, shareOf(mine, page, !hasMore), { places, rest: !hasMore });
  }, [shelf, items, sort, q, category, device, page, hasMore, data.pro, data.correctedQuery]);
  if (inserts.length === 3 && items.length === 24 && next) inserts.push({ at: 24, id: "next-page", node: nextPageTile(next) });
  const sortOptions = catalogSortOptions(Boolean(filters.q));
  const sortLabel = sortOptions.find((option) => option.id === sort)?.label ?? "Trending";
  const deviceLabel = CATALOG_DEVICES.find((d) => d.id === device)?.label;

  const pickedColour = colourForQuery(q);
  const heading = pickedColour
    ? `${pickedColour.label} wallpapers`
    : q
    ? `“${q}” wallpapers`
    : categoryName
      ? `${categoryName} wallpapers`
      : "Wallpaper collections";

  const chips: Array<{ label: string; href: string }> = [
    ...(q ? [{ label: `“${q}”`, href: hrefWith({ q: undefined }) }] : []),
    ...(categoryName ? [{ label: categoryName, href: hrefWith({ category: undefined }) }] : []),
    ...(deviceLabel && device ? [{ label: deviceLabel, href: hrefWith({ device: undefined }) }] : []),
    ...(sort !== "trending" ? [{ label: sortLabel, href: hrefWith({ sort: undefined }) }] : []),
  ];

  return (
    <>
      <DesktopNav />
    <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
      <Breadcrumbs items={[{ name: "Home", href: HOME_PATH }, { name: "Wallpapers" }]} />
      <h1 className="mt-6 font-display text-4xl text-fg">{heading}</h1>
      <p className={cn("mt-3 max-w-2xl text-sm leading-relaxed text-muted", anyFilter && "max-lg:hidden")}>
        HD and 4K plates for iPhone, Android, iPad and tablets. Search by name or subject, narrow by collection and device, then download the original file.
      </p>

      {/* A plain GET form: every filter works before JavaScript loads, and the
          result URL can be shared. Once hydrated, changes apply instantly. */}
      <form
        ref={formRef}
        action="/wallpapers"
        method="get"
        role="search"
        aria-label="Search and filter wallpapers"
        className={cn("mt-6 rounded-[20px] bg-surface p-3 ring-1 ring-border/70 sm:p-4", anyFilter && "max-lg:flex max-lg:flex-col")}
        onSubmit={(event) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("q") ?? "").trim();
          if (value) rememberSearch(value);
          go({ q: value || undefined });
        }}
      >
        <CatalogSearchBox
          defaultValue={q ?? ""}
          onSearch={(value) => go({ q: value })}
          onCategory={(slug) => go({ category: slug, q: undefined })}
          onWallpaper={(slug) => void navigate({ to: "/wallpaper/$id", params: { id: slug } })}
        />

        {anyFilter ? (
          <input
            ref={filtersToggleRef}
            id="catalog-filters-toggle"
            type="checkbox"
            aria-controls="catalog-filters"
            className="peer sr-only lg:hidden"
          />
        ) : null}

        <div
          id="catalog-filters"
          className={cn(anyFilter && "max-lg:order-last max-lg:mt-3 max-lg:hidden max-lg:border-t max-lg:border-border max-lg:peer-checked:block")}
        >
          <div className="mt-3 grid gap-3 lg:flex lg:flex-wrap lg:items-end lg:gap-4">
            <label className="grid gap-1.5 lg:w-60">
              <span className="text-xs font-medium text-subtle">Collection</span>
              <span className="relative">
                <select
                  name="category"
                  value={filters.category ?? ""}
                  onChange={(event) => go({ category: event.target.value || undefined })}
                  className="h-11 w-full appearance-none rounded-full bg-elevated pl-4 pr-10 text-sm text-fg ring-1 ring-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">All collections</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <SlidersHorizontal className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
              </span>
            </label>

            <Segmented
              legend="Device"
              name="device"
              value={filters.device ?? ""}
              options={CATALOG_DEVICES.map((d) => ({ value: d.id ?? "", label: d.id ? d.label : "All", hint: d.hint }))}
              onChange={(value) => go({ device: parseCatalogDevice(value) })}
            />

            <Segmented
              legend="Sort by"
              name="sort"
              value={filters.sort ?? "trending"}
              options={sortOptions.map((o) => ({ value: o.id, label: o.label, hint: o.hint }))}
              onChange={(value) => go({ sort: parseCatalogSort(value) ?? "trending" })}
            />

            <noscript>
              <button type="submit" className="h-11 rounded-full bg-fg px-5 text-sm font-medium text-bg">
                Apply filters
              </button>
            </noscript>
          </div>

          <ColourRow
            className="mt-4 border-t border-border pt-3"
            label="Colour"
            activeId={pickedColour?.id}
            hrefFor={(colour) => hrefWith({ q: colour.query })}
            onPick={(colour) => go({ q: colour.query })}
          />
        </div>

        {chips.length > 0 ? (
          <div
            className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3 max-lg:border-t-0 max-lg:pt-0 max-lg:peer-checked:[&>label]:bg-fg max-lg:peer-checked:[&>label]:text-bg max-lg:peer-focus-visible:[&>label]:ring-2 max-lg:peer-focus-visible:[&>label]:ring-ring"
            aria-label="Active filters"
          >
            <label
              htmlFor="catalog-filters-toggle"
              className="inline-flex h-9 cursor-pointer select-none items-center gap-1.5 rounded-full bg-elevated px-3.5 text-sm font-medium text-fg ring-1 ring-border lg:hidden"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              Filters
            </label>
            {chips.map((chip) => (
              <a
                key={chip.label}
                href={chip.href}
                rel="nofollow"
                aria-label={`Remove filter ${chip.label}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-elevated pl-3 pr-2 text-sm text-fg hover:bg-bg"
              >
                {chip.label}
                <X className="size-3.5 text-muted" aria-hidden="true" />
              </a>
            ))}
            <a href="/wallpapers" className="ml-1 inline-flex h-9 items-center text-sm text-muted hover:text-fg">
              Clear all
            </a>
          </div>
        ) : null}
      </form>

      {q && correctedQuery ? (
        <p className="mt-6 rounded-xl bg-elevated px-4 py-3 text-sm text-muted">
          Nothing matched “{q}”. Showing results for{" "}
          <a href={hrefWith({ q: correctedQuery })} className="text-fg underline underline-offset-2">
            {correctedQuery}
          </a>
          .
        </p>
      ) : null}

      {!anyFilter && page === 1 ? (
        <nav aria-label="Wallpaper collections" className="mt-6 flex flex-wrap gap-2">
          {categories.map((c) => (
            <a
              key={c.id}
              href={categoryPath(c.slug)}
              className="grid h-9 place-items-center rounded-full bg-elevated px-3.5 text-sm text-fg transition-colors hover:bg-surface"
            >
              {c.name}
            </a>
          ))}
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
      ) : null}

      {!anyFilter && page === 1 && curated.length > 0 ? (
        <section className="mt-10" aria-labelledby="curated-collections-title">
          <h2 id="curated-collections-title" className="mb-4 font-display text-2xl text-fg">
            Curated collections
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {curated.map(({ category: c, label, blurb }) => (
              <a
                key={c.slug}
                href={categoryPath(c.slug)}
                className="group relative overflow-hidden rounded-lg bg-elevated ring-1 ring-border"
              >
                <div className="aspect-[4/5] overflow-hidden">
                  <img
                    src={sharpThumb(c.coverUrl || categoryPreview(c.slug))}
                    onError={(event) => fallBackToThumbnail(event.currentTarget, c.coverUrl || categoryPreview(c.slug))}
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

      {q && data.others.banners.length + data.others.pfps.length > 0 ? (
        <div className="mt-8 space-y-10">
          <KindResults query={{ kind: "banner", rest: q }} items={data.others.banners} limit={6} />
          <KindResults query={{ kind: "pfp", rest: q }} items={data.others.pfps} limit={10} />
        </div>
      ) : null}

      <section className={cn("mt-10", anyFilter && "max-lg:mt-5")} aria-labelledby="results-title">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="results-title" className="font-display text-2xl text-fg">
            {q || category || device ? "Results" : sortLabel}
          </h2>
          {items.length > 0 ? (
            <p className="text-xs text-subtle">
              {page > 1 ? `Page ${page} · ` : ""}
              {q ? `${sortLabel} first` : sortLabel}
              {categoryName ? ` · ${categoryName}` : ""}
              {deviceLabel && device ? ` · ${deviceLabel}` : ""}
            </p>
          ) : null}
        </div>
        {shown.length > 0 ? (
          <WallpaperGrid items={shown} eager={4} inserts={inserts} />
        ) : (
          <div className="rounded-[20px] bg-elevated px-5 py-8 text-center">
            <p className="text-sm text-fg">
              Nothing found{q ? ` for “${q}”` : ""}
              {categoryName ? ` in ${categoryName}` : ""}
              {deviceLabel && device ? ` for ${deviceLabel.toLowerCase()}` : ""}.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
              {category ? (
                <a href={hrefWith({ category: undefined })} rel="nofollow" className="rounded-full bg-surface px-4 py-2 text-fg hover:bg-bg">
                  Search all collections
                </a>
              ) : null}
              {device ? (
                <a href={hrefWith({ device: undefined })} rel="nofollow" className="rounded-full bg-surface px-4 py-2 text-fg hover:bg-bg">
                  Include all devices
                </a>
              ) : null}
              <a href="/wallpapers" className="rounded-full bg-surface px-4 py-2 text-fg hover:bg-bg">
                Browse everything
              </a>
            </div>
          </div>
        )}
      </section>
      <nav className="mt-10 flex items-center gap-4 text-sm" aria-label="Pagination">
        {prev ? (
          <a href={hrefWith({}, prev)} rel={anyFilter ? "nofollow" : undefined} className="text-muted hover:text-fg">
            Previous
          </a>
        ) : (
          <span className="text-subtle">Previous</span>
        )}
        <span className="text-muted">Page {page}</span>
        {next ? (
          <a href={hrefWith({}, next)} rel={anyFilter ? "nofollow" : undefined} className="text-muted hover:text-fg">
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

/**
 * Radio buttons styled as a segmented switch: native inputs, so they submit
 * with the form and work with the keyboard and before hydration.
 */
function Segmented({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: string;
  options: Array<{ value: string; label: string; hint: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-subtle">{legend}</legend>
      <div className="flex rounded-full bg-elevated p-1 ring-1 ring-border">
        {options.map((option) => (
          <label
            key={option.value || "all"}
            title={option.hint}
            className={cn(
              "relative grid h-9 flex-1 cursor-pointer place-items-center rounded-full px-3.5 text-sm whitespace-nowrap text-muted transition-colors hover:text-fg lg:flex-none",
              "has-[:checked]:bg-fg has-[:checked]:text-bg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
