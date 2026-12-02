import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * Search box for TikTok banners on phones and tablets. A plain GET form to
 * /banners?q=, so it works before JavaScript loads and the result URL can be
 * shared. On desktop the search bar in the top navigation searches banners
 * instead (see DesktopSearch), the same as on PFP pages.
 */
export function BannerSearch({ q }: { q?: string }) {
  return (
    <form action="/banners" method="get" role="search" className="relative mt-6 max-w-xl lg:hidden">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
      <Input
        type="search"
        name="q"
        defaultValue={q || ""}
        placeholder="Search banners: anime, quotes, cats…"
        aria-label="Search TikTok banners"
        maxLength={80}
        enterKeyHint="search"
        className="mw-glass-button pl-10 pr-10 text-base sm:text-sm"
      />
      {q ? (
        <a
          href="/banners"
          aria-label="Clear search"
          className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center text-muted hover:text-fg"
        >
          <X className="size-4" aria-hidden="true" />
        </a>
      ) : null}
    </form>
  );
}
