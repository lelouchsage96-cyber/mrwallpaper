import { createFileRoute, redirect } from "@tanstack/react-router";

// Lock & Home pairs were retired. Old links (shared, bookmarked, or in past
// notifications) land on the wallpaper catalogue instead of a 404.
export const Route = createFileRoute("/pair/$slug")({
  beforeLoad: () => {
    throw redirect({ href: "/wallpapers", statusCode: 301 });
  },
});
