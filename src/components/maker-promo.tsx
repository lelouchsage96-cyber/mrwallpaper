import { ArrowRight, PenLine } from "lucide-react";
import type { MakerMode } from "@/lib/wallpaper-maker";

/**
 * Links to the "Make your own wallpaper" page. Each placement passes its own
 * `from`, which the maker records with every download, so the admin panel
 * shows which link leads to wallpapers being made.
 */
function makerHref(from: string, mode?: MakerMode | null): string {
  const params = new URLSearchParams({ from });
  if (mode) params.set("mode", mode);
  return `/create?${params.toString()}`;
}

const COPY: Record<"verse" | "quote", { title: string; body: string }> = {
  verse: { title: "Make your own verse wallpaper", body: "Your favourite verse on a background you pick, sized for your phone." },
  quote: { title: "Make your own quote wallpaper", body: "Type any quote, pick a style and download it for your phone." },
};

/** A compact card for verse and quote wallpaper pages. */
export function MakerPromoCard({ mode }: { mode: "verse" | "quote" }) {
  const copy = COPY[mode];
  return (
    <a
      href={makerHref("wallpaper_page", mode)}
      className="group mt-4 flex items-center gap-3 rounded-2xl bg-elevated p-3 pr-4 shadow-[var(--shadow-border)] transition-colors hover:bg-surface lg:mt-6"
    >
      <MiniPhone text={mode === "verse" ? "Be still" : "Keep going"} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-fg">{copy.title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{copy.body}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </a>
  );
}

/** A wide tile for the home page. */
export function MakerPromoTile() {
  return (
    <a
      href={makerHref("home")}
      className="group relative flex items-center gap-4 overflow-hidden rounded-[20px] p-4 text-white shadow-[var(--shadow-border)] sm:p-5 lg:gap-6 lg:p-6"
      style={{ backgroundImage: "linear-gradient(120deg, #2b1b4e 0%, #6b3a7a 55%, #e0708c 100%)" }}
    >
      <MiniPhone text="Your name" large />
      <span className="min-w-0 flex-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.18em] text-white/70 uppercase">
          <PenLine className="size-3.5" aria-hidden="true" />
          New
        </span>
        <span className="mt-1 block font-display text-2xl leading-tight lg:text-3xl">Make your own wallpaper</span>
        <span className="mt-1 block text-sm text-white/80">Put a Bible verse, a quote or your name on it. Free, in seconds.</span>
        <span className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-[#2b1b4e] transition-transform group-hover:-translate-y-0.5">
          Try it
          <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      </span>
    </a>
  );
}

/** A one-line prompt for the download sheet. */
export function MakerPromoLine() {
  return (
    <a
      href={makerHref("download_sheet")}
      className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-2xl px-4 text-sm text-muted transition-colors hover:bg-elevated hover:text-fg"
    >
      <span>Want your own words on a wallpaper?</span>
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-fg">
        Make your own
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </span>
    </a>
  );
}

function MiniPhone({ text, large = false }: { text: string; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={
        large
          ? "grid h-28 w-14 shrink-0 place-items-center rounded-[14px] border-[3px] border-black/70 bg-[linear-gradient(160deg,#0b0b14,#262a52)] px-1 text-center shadow-lg lg:h-32 lg:w-16"
          : "grid h-16 w-8 shrink-0 place-items-center rounded-[9px] border-2 border-black/70 bg-[linear-gradient(160deg,#0b0b14,#262a52)] px-0.5 text-center"
      }
    >
      <span className={large ? "font-display text-[13px] leading-tight text-white lg:text-[15px]" : "font-display text-[8px] leading-tight text-white"}>
        {text}
      </span>
    </span>
  );
}
