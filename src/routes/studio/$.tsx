import { createFileRoute, redirect } from "@tanstack/react-router";

// The Creator Studio was retired. Any old /studio/* link (submit, apply, …)
// goes to the community submission page.
export const Route = createFileRoute("/studio/$")({
  beforeLoad: () => {
    throw redirect({ to: "/submit" });
  },
});
