import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/** Favorites and Boards are two views of what you've saved. */
export function SavedTabs({ active }: { active: "favorites" | "boards" }) {
  const tab = (on: boolean) =>
    cn("inline-flex min-h-10 items-center rounded-full px-4 text-sm transition-colors", on ? "bg-fg text-bg" : "text-muted hover:text-fg");
  return (
    <nav aria-label="Saved" className="inline-flex rounded-full bg-elevated p-1">
      <Link to="/app/favorites" className={tab(active === "favorites")} aria-current={active === "favorites" ? "page" : undefined}>
        Favorites
      </Link>
      <Link to="/app/boards" className={tab(active === "boards")} aria-current={active === "boards" ? "page" : undefined}>
        Boards
      </Link>
    </nav>
  );
}
