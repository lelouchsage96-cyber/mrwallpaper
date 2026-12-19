import { createFileRoute, redirect } from "@tanstack/react-router";

/** Favorites became boards; everyone's favorites now live in a "Favorites"
 * board. Old links and home-screen shortcuts land on the boards list. */
export const Route = createFileRoute("/app/favorites")({
  beforeLoad: () => {
    throw redirect({ to: "/app/boards", replace: true });
  },
});
