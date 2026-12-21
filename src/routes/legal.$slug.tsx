import { createFileRoute, notFound } from "@tanstack/react-router";
import { InfoPageHeader } from "@/components/info-page-header";
import { SiteFooter } from "@/components/site-footer";
import { brand } from "@/lib/brand";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/legal/$slug")({
  loader: async ({ params }) => {
    // Loaded on demand: the policy text stays out of the main bundle, and the
    // loader runs on the server first so the text is still in the HTML.
    const { LEGAL_PAGES } = await import("@/lib/legal-pages");
    const page = LEGAL_PAGES[params.slug];
    if (!page) throw notFound();
    return { page };
  },
  head: ({ params, loaderData }) => {
    const page = loaderData?.page;
    if (!page) return pageHead({ title: `Page not found | ${brand.name}`, description: brand.positioning, path: `/legal/${params.slug}`, noindex: true });
    return pageHead({ title: `${page.title} | ${brand.name}`, description: page.body[0]?.slice(0, 160) || brand.positioning, path: `/legal/${params.slug}` });
  },
  component: LegalPage,
});

function LegalPage() {
  const { page } = Route.useLoaderData();

  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-[calc(env(safe-area-inset-top)+1.5rem)] sm:pt-[calc(env(safe-area-inset-top)+2rem)]">
      <InfoPageHeader
        eyebrow={page.eyebrow}
        title={page.title}
        description={`Important information about ${page.title.toLowerCase()} on MrWallpaper.`}
      />

      <article className="mt-8 max-w-2xl rounded-2xl border border-border/70 bg-elevated/45 p-5 sm:p-6">
        <div className="space-y-4 text-sm leading-relaxed text-muted sm:text-base">
          {page.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </div>
      </article>

      <SiteFooter />
    </main>
  );
}
