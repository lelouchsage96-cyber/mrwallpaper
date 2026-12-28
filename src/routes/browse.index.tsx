import { createFileRoute } from "@tanstack/react-router";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { SiteFooter } from "@/components/site-footer";
import { SoftLink } from "@/components/soft-link";
import { browsePath } from "@/lib/browse-names";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { breadcrumbJsonLd, pageHead } from "@/lib/seo";
import { getBrowseIndex } from "@/lib/server/api";

export const Route = createFileRoute("/browse/")({
  loader: () => getBrowseIndex(),
  headers: () => publicDocumentHeaders(),
  staleTime: 30_000,
  head: () =>
    pageHead({
      title: "All Wallpapers, PFPs & Banners A to Z | MrWallpaper",
      description: "Every wallpaper, PFP and TikTok banner on MrWallpaper by name. Pick a collection and jump to the one you remember.",
      path: browsePath(),
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "A to Z", path: browsePath() },
        ]),
      ],
    }),
  component: BrowseIndexPage,
});

function BrowseIndexPage() {
  const { total, lists } = Route.useLoaderData();
  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
        <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "A to Z" }]} />
        <h1 className="mt-6 font-display text-4xl text-fg">Browse A to Z</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          All {total.toLocaleString("en-US")} designs by name. Pick a collection to find one you remember.
        </p>
        <ul className="mt-8 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {lists.map((list) => (
            <li key={list.slug}>
              <SoftLink
                href={browsePath(list.slug)}
                className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-elevated px-4 text-sm font-medium text-fg ring-1 ring-border/70 transition-colors hover:bg-surface"
              >
                {list.name}
                <span className="text-xs font-normal tabular-nums text-subtle">{list.count.toLocaleString("en-US")}</span>
              </SoftLink>
            </li>
          ))}
        </ul>
        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
