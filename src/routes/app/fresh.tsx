import { createFileRoute, redirect } from "@tanstack/react-router";

// "Fresh" is Explore sorted by Latest. Old links and bookmarks land there.
export const Route = createFileRoute("/app/fresh")({
  beforeLoad: () => {
    throw redirect({ to: "/app/explore", search: { sort: "latest" }, replace: true });
  },
});
