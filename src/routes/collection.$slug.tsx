import { createFileRoute, redirect } from "@tanstack/react-router";

// Curated collections were retired. Old links land on the wallpaper catalogue.
export const Route = createFileRoute("/collection/$slug")({
  beforeLoad: () => {
    throw redirect({ href: "/wallpapers", statusCode: 301 });
  },
});
