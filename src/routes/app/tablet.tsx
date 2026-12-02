import { createFileRoute, redirect } from "@tanstack/react-router";

// "For iPad & Tablets" is Explore filtered to tablets, newest first. Old links land there.
export const Route = createFileRoute("/app/tablet")({
  beforeLoad: () => {
    throw redirect({ to: "/app/explore", search: { device: "tablet", sort: "latest" }, replace: true });
  },
});
