import { createRouter } from "@tanstack/react-router";
import { AppErrorComponent } from "@/lib/error-component";
import { watchSheets } from "@/lib/sheet-history";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  let pageKey: () => string | undefined = () => undefined;
  // First, so that it hears of a step back before the router does.
  if (typeof window !== "undefined") watchSheets(() => pageKey());
  const router = createRouter({ routeTree, defaultErrorComponent: AppErrorComponent, scrollRestoration: true });
  pageKey = () => router.history.location.state.__TSR_key;
  return router;
}
