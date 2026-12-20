import { COLOURS, type Colour } from "@/lib/colours";
import { cn } from "@/lib/utils";

/**
 * "Browse by colour": a row of swatch chips, each a plain link to the colour's
 * search, so it works before JavaScript loads. Scrolls sideways on phones.
 */
export function ColourRow({
  hrefFor,
  onPick,
  activeId,
  label = "Browse by colour",
  className,
  labelClassName,
  colours = COLOURS,
  clearHref,
  ariaLabel = "Wallpapers by colour",
}: {
  hrefFor: (colour: Colour) => string;
  /** Optional in-app navigation; the link's href stays the fallback. */
  onPick?: (colour: Colour) => void;
  activeId?: string;
  label?: string | null;
  className?: string;
  /** Extra classes for the label, e.g. to hide it on phones where the swatches speak for themselves. */
  labelClassName?: string;
  /** Only these colours (for catalogues where some colours have no matches). */
  colours?: Colour[];
  /** When given, tapping the active colour goes here (clears the filter). */
  clearHref?: string;
  ariaLabel?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      {label ? (
        <p className={cn("mb-2 text-xs font-medium tracking-[0.18em] text-subtle uppercase", labelClassName)}>{label}</p>
      ) : null}
      <nav
        aria-label={ariaLabel}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {colours.map((colour) => {
          const active = colour.id === activeId;
          return (
            <a
              key={colour.id}
              href={active && clearHref ? clearHref : hrefFor(colour)}
              rel="nofollow"
              aria-current={active ? "page" : undefined}
              onClick={
                onPick && !(active && clearHref)
                  ? (event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                      event.preventDefault();
                      onPick(colour);
                    }
                  : undefined
              }
              className={cn(
                "inline-flex h-10 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-3.5 text-sm transition-colors lg:h-9",
                active ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface",
              )}
            >
              <span
                aria-hidden="true"
                className="size-6 rounded-full ring-1 ring-inset ring-fg/20 lg:size-[1.375rem]"
                style={{
                  background: `radial-gradient(circle at 32% 28%, rgb(255 255 255 / 0.45), transparent 55%), ${colour.hex}`,
                }}
              />
              {colour.label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
