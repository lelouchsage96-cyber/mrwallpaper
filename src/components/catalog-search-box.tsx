import { Clock3, CornerDownLeft, FolderOpen, LoaderCircle, Search, TrendingUp, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { POPULAR_SEARCHES } from "@/lib/home-discovery";
import { highlightParts, type Suggestions } from "@/lib/search-suggest";
import { getSearchSuggestions } from "@/lib/server/search-v2";
import { readRecent, rememberSearch } from "@/lib/recent-searches";
import { cn } from "@/lib/utils";

type Result = Suggestions & { correction?: string };
const EMPTY: Result = { terms: [], categories: [], wallpapers: [] };
/** Per-page memory of answers, so backspacing never refetches. */
const answered = new Map<string, Result>();

type Option =
  | { kind: "term"; value: string; recent?: boolean; popular?: boolean }
  | { kind: "category"; name: string; slug: string }
  | { kind: "wallpaper"; id: string; slug: string; title: string; categoryName: string; thumbnailUrl: string };

function optionKey(option: Option): string {
  if (option.kind === "term") return `t:${option.value}`;
  if (option.kind === "category") return `c:${option.slug}`;
  return `w:${option.id}`;
}

function Highlighted({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((part, index) =>
        part.match ? (
          <strong key={index} className="font-semibold text-fg">
            {part.text}
          </strong>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Search input with type-ahead suggestions: search terms, collections and
 * wallpapers by name, plus recent and popular searches before typing.
 *
 * It is a plain `name="q"` input inside the caller's GET form, so searching
 * works before JavaScript loads; once hydrated, picks go through the callbacks.
 */
export function CatalogSearchBox({
  defaultValue = "",
  placeholder = "Search wallpapers by name, style or subject…",
  onSearch,
  onCategory,
  onWallpaper,
  className,
  inputClassName,
}: {
  defaultValue?: string;
  placeholder?: string;
  onSearch: (query: string) => void;
  onCategory: (slug: string) => void;
  onWallpaper: (slug: string) => void;
  className?: string;
  inputClassName?: string;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const term = value.trim();

  useEffect(() => setValue(defaultValue), [defaultValue]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  // Enter and the Search button submit the page's own form. Close the list
  // then, or it stays over the results it just asked for.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const submitted = () => {
      setOpen(false);
      // Puts a phone's keyboard away too, so the results are in view.
      inputRef.current?.blur();
    };
    form.addEventListener("submit", submitted);
    return () => form.removeEventListener("submit", submitted);
  }, []);

  useEffect(() => {
    setActive(-1);
    if (!open || !term) {
      setResult(EMPTY);
      setLoading(false);
      return;
    }
    const key = term.toLowerCase();
    const cached = answered.get(key);
    if (cached) {
      setResult(cached);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void getSearchSuggestions({ data: { q: term.slice(0, 80) } })
        .then((next: Result) => {
          answered.set(key, next);
          if (!cancelled) setResult(next);
        })
        .catch(() => {
          if (!cancelled) setResult(EMPTY);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term, open]);

  const options: Option[] = term
    ? [
        ...result.terms.map((value): Option => ({ kind: "term", value })),
        ...result.categories.map((c): Option => ({ kind: "category", name: c.name, slug: c.slug })),
        ...result.wallpapers.map((w): Option => ({ kind: "wallpaper", ...w })),
      ]
    : [
        ...recent.map((value): Option => ({ kind: "term", value, recent: true })),
        ...POPULAR_SEARCHES.filter((p) => !recent.some((r) => r.toLowerCase() === p)).slice(0, 6).map(
          (value): Option => ({ kind: "term", value, popular: true }),
        ),
      ];

  function choose(option: Option) {
    setOpen(false);
    if (option.kind === "term") {
      setValue(option.value);
      rememberSearch(option.value);
      onSearch(option.value);
    } else if (option.kind === "category") {
      onCategory(option.slug);
    } else {
      if (term) rememberSearch(term);
      onWallpaper(option.slug);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      setOpen(true);
      setActive((current) =>
        event.key === "ArrowDown"
          ? (current + 1) % options.length
          : current <= 0
            ? options.length - 1
            : current - 1,
      );
      return;
    }
    if (event.key === "Enter" && open && active >= 0 && options[active]) {
      event.preventDefault();
      choose(options[active]);
    }
  }

  const showPanel = open && (options.length > 0 || (term.length > 0 && !loading) || Boolean(result.correction));
  const activeId = active >= 0 && options[active] ? `${listId}-${active}` : undefined;
  let index = -1;
  const renderOption = (option: Option) => {
    index += 1;
    const i = index;
    const selected = i === active;
    const common = {
      id: `${listId}-${i}`,
      role: "option" as const,
      "aria-selected": selected,
      onPointerDown: (event: React.PointerEvent) => event.preventDefault(),
      onClick: () => choose(option),
      onPointerEnter: () => setActive(i),
      className: cn(
        "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm text-muted",
        selected && "bg-surface text-fg",
      ),
    };
    if (option.kind === "term") {
      const Icon = option.recent ? Clock3 : option.popular ? TrendingUp : Search;
      return (
        <li key={optionKey(option)} {...common}>
          <Icon className="size-4 shrink-0 text-subtle" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            <Highlighted text={option.value} query={term} />
          </span>
          {selected ? <CornerDownLeft className="size-3.5 shrink-0 text-subtle" aria-hidden="true" /> : null}
        </li>
      );
    }
    if (option.kind === "category") {
      return (
        <li key={optionKey(option)} {...common}>
          <FolderOpen className="size-4 shrink-0 text-subtle" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            <Highlighted text={option.name} query={term} />
          </span>
          <span className="shrink-0 text-xs text-subtle">Collection</span>
        </li>
      );
    }
    return (
      <li key={optionKey(option)} {...common}>
        <img
          src={option.thumbnailUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-10 w-6 shrink-0 rounded-md bg-elevated object-cover"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate">
            <Highlighted text={option.title} query={term} />
          </span>
          <span className="block truncate text-xs text-subtle">{option.categoryName}</span>
        </span>
      </li>
    );
  };

  const termOptions = options.filter((o) => o.kind === "term");
  const categoryOptions = options.filter((o) => o.kind === "category");
  const wallpaperOptions = options.filter((o) => o.kind === "wallpaper");
  const recentOptions = termOptions.filter((o) => o.kind === "term" && o.recent);
  const popularOptions = termOptions.filter((o) => o.kind === "term" && o.popular);

  return (
    <div ref={rootRef} className={cn("relative min-w-0", className)}>
      <div className="flex h-12 items-center gap-2 rounded-full bg-elevated pl-4 pr-1.5 ring-1 ring-border focus-within:ring-fg/40">
        <Search className="size-4 shrink-0 text-subtle" aria-hidden="true" />
        <input
          ref={inputRef}
          name="q"
          type="search"
          role="combobox"
          aria-label="Search wallpapers"
          aria-autocomplete="list"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-activedescendant={activeId}
          enterKeyHint="search"
          autoComplete="off"
          maxLength={80}
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            setRecent(readRecent());
            setOpen(true);
          }}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-subtle focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden",
            inputClassName,
          )}
        />
        {loading ? <LoaderCircle className="size-4 shrink-0 animate-spin text-subtle" aria-hidden="true" /> : null}
        {value ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setValue("");
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="grid size-9 shrink-0 place-items-center rounded-full text-subtle hover:text-fg"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="submit"
          className="grid h-9 shrink-0 place-items-center rounded-full bg-fg px-4 text-sm font-medium text-bg transition-opacity hover:opacity-90"
        >
          Search
        </button>
      </div>

      {showPanel ? (
        <div className="mw-glass mw-glass-panel absolute inset-x-0 top-[calc(100%+0.5rem)] z-50 max-h-[min(70vh,28rem)] overflow-y-auto overscroll-contain rounded-2xl p-2">
          <ul id={listId} role="listbox" aria-label="Search suggestions" className="space-y-0.5">
            {term ? (
              <>
                {termOptions.length ? <GroupLabel>Suggestions</GroupLabel> : null}
                {termOptions.map(renderOption)}
                {categoryOptions.length ? <GroupLabel>Collections</GroupLabel> : null}
                {categoryOptions.map(renderOption)}
                {wallpaperOptions.length ? <GroupLabel>Wallpapers</GroupLabel> : null}
                {wallpaperOptions.map(renderOption)}
              </>
            ) : (
              <>
                {recentOptions.length ? <GroupLabel>Recent</GroupLabel> : null}
                {recentOptions.map(renderOption)}
                {popularOptions.length ? <GroupLabel>Popular searches</GroupLabel> : null}
                {popularOptions.map(renderOption)}
              </>
            )}
          </ul>
          {term && !loading && options.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted">
              {result.correction ? (
                <>
                  Did you mean{" "}
                  <button
                    type="button"
                    className="text-fg underline underline-offset-2"
                    onClick={() => choose({ kind: "term", value: result.correction ?? term })}
                  >
                    {result.correction}
                  </button>
                  ?
                </>
              ) : (
                <>No suggestions. Press Enter to search everything for “{term}”.</>
              )}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <li role="presentation" className="px-3 pb-1 pt-2 text-[11px] font-medium tracking-[0.14em] text-subtle uppercase">
      {children}
    </li>
  );
}
