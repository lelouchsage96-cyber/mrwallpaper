import { createFileRoute, notFound } from "@tanstack/react-router";
import { NotFoundPage, notFoundHead } from "@/components/not-found-page";

// Private page. People with access get the app itself; for everyone else this
// falls through to the same "page not found" as any address that doesn't exist.
export const Route = createFileRoute("/mockups/")({
  server: {
    handlers: {
      GET: async ({ request, next }) => {
        const { mockupFileResponse } = await import("@/lib/server/mockup-files.server");
        return (await mockupFileResponse(request, undefined)) ?? next();
      },
    },
  },
  beforeLoad: () => {
    throw notFound();
  },
  head: () => notFoundHead(),
  component: NotFoundPage,
});
