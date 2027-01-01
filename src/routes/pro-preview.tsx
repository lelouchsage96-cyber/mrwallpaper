import { createFileRoute, notFound } from "@tanstack/react-router";
import { NotFoundPage } from "@/components/not-found-page";
import { ProPreviewView } from "@/components/ops/pro-preview-view";
import { getProPreview, type ProPreview } from "@/lib/server/pro";

/** The Pro page before it opens. For the admin alone: anyone else gets the page a wrong address gets. */
export const Route = createFileRoute("/pro-preview")({
  loader: async (): Promise<ProPreview> => {
    const preview = await getProPreview();
    if (!preview) throw notFound();
    return preview;
  },
  staleTime: 0,
  gcTime: 0,
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? "Preview of the Pro page | MrWallpaper" : "Page not found | MrWallpaper" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  notFoundComponent: NotFoundPage,
  component: PreviewPage,
});

function PreviewPage() {
  return <ProPreviewView preview={Route.useLoaderData()} />;
}
