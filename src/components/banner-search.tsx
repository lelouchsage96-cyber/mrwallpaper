import { useNavigate } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { SoftLink } from "@/components/soft-link";
import { Input } from "@/components/ui/input";
import { catalogHref, type CatalogSort } from "@/lib/catalog-sort";
import { parsePfpQuery } from "@/lib/pfp-filters";

/**
 * Search box for TikTok banners on phones and tablets. On a theme page it
 * searches inside that theme. A plain GET form, so it works before
 * JavaScript loads and the result URL can be shared. On desktop the search
 * bar in the top navigation searches banners instead (see DesktopSearch), the
 * same as on PFP pages.
 */
export function BannerSearch({
  q,
  path = "/banners",
  sort,
  themeName,
}: {
  q?: string;
  path?: string;
  sort?: CatalogSort;
  themeName?: string;
}) {
  const navigate = useNavigate();
  return (
    <form
      action={path}
      method="get"
      role="search"
      className="relative mt-4 max-w-xl sm:mt-6 lg:hidden"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("q");
        event.currentTarget.querySelector("input")?.blur();
        void navigate({ href: catalogHref(path, { sort, q: parsePfpQuery(value) }) });
      }}
    >
      <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
      <Input
        key={q ?? ""}
        type="search"
        name="q"
        defaultValue={q || ""}
        placeholder={themeName ? `Search ${themeName.toLowerCase()} banners` : "Search banners: anime, quotes, cats…"}
        aria-label={themeName ? `Search ${themeName} TikTok banners` : "Search TikTok banners"}
        maxLength={80}
        enterKeyHint="search"
        className="mw-glass-button pl-10 pr-10 text-base sm:text-sm"
      />
      {sort && sort !== "trending" ? <input type="hidden" name="sort" value={sort} /> : null}
      {q ? (
        <SoftLink
          href={catalogHref(path, { sort })}
          aria-label="Clear search"
          className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center text-muted hover:text-fg"
        >
          <X className="size-4" aria-hidden="true" />
        </SoftLink>
      ) : null}
    </form>
  );
}
