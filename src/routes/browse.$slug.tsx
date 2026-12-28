import { createFileRoute, notFound } from "@tanstack/react-router";
import { useMemo } from "react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { SiteFooter } from "@/components/site-footer";
import { SoftLink } from "@/components/soft-link";
import { browsePath, groupByLetter } from "@/lib/browse-names";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { breadcrumbJsonLd, pageHead } from "@/lib/seo";
import { MIN_INDEXABLE_CATEGORY_SIZE } from "@/lib/seo-discovery";
import { getBrowseList } from "@/lib/server/api";

export const Route = createFileRoute("/browse/$slug")({
  loader: async ({ params }) => {
    const list = await getBrowseList({ data: { slug: params.slug } });
    if (!list) throw notFound();
    return list;
  },
  headers: () => publicDocumentHeaders(),
  staleTime: 30_000,
  head: ({ loaderData, params }) => {
    const name = loaderData?.name ?? "Designs";
    const count = loaderData?.items.length ?? 0;
    const path = browsePath(params.slug);
    return pageHead({
      title: `${name} A to Z | MrWallpaper`,
      description: `All ${count.toLocaleString("en-US")} ${name} on MrWallpaper by name, free to download.`,
      path,
      robots: count < MIN_INDEXABLE_CATEGORY_SIZE ? "noindex" : undefined,
      jsonLd: [
        breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "A to Z", path: browsePath() },
          { name, path },
        ]),
      ],
    });
  },
  component: BrowseListPage,
});

function BrowseListPage() {
  const { name, galleryPath, items } = Route.useLoaderData();
  const groups = useMemo(() => groupByLetter(items), [items]);
  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:pb-20 lg:pt-6">
        <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "A to Z", href: browsePath() }, { name }]} />
        <h1 className="mt-6 font-display text-4xl text-fg">{name} A to Z</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          {items.length.toLocaleString("en-US")} designs by name.{" "}
          <SoftLink href={galleryPath} className="font-medium text-fg underline underline-offset-4">
            See them as pictures
          </SoftLink>
        </p>
        <nav aria-label="Jump to a letter" className="mt-6 flex flex-wrap gap-1.5">
          {groups.map(({ letter }) => (
            <a
              key={letter}
              href={`#${letter === "#" ? "other" : letter}`}
              className="grid size-10 place-items-center rounded-full bg-elevated text-sm text-fg hover:bg-surface"
            >
              {letter}
            </a>
          ))}
        </nav>
        {groups.map(({ letter, items: named }) => {
          const id = letter === "#" ? "other" : letter;
          return (
            <section key={letter} aria-labelledby={id} className="mt-8 border-t border-border pt-4">
              <h2 id={id} className="scroll-mt-24 font-display text-2xl text-fg">{letter}</h2>
              <ul className="mt-2 gap-x-8 sm:columns-2 lg:columns-3">
                {named.map((item) => (
                  <li key={item.path} className="break-inside-avoid">
                    <a href={item.path} className="block py-2.5 text-sm leading-snug text-muted hover:text-fg">
                      {item.title}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
