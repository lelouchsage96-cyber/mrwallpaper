import { ArrowRight, PenLine } from "lucide-react";
import type { MakerMode } from "@/lib/wallpaper-maker";
import { cn } from "@/lib/utils";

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

/** Sample designs shown on the home tile, using the maker's own backgrounds. */
const SAMPLES: Array<{ bg: string; ink: string; text: string; sub?: string; font: string; tilt: string }> = [
  { bg: "linear-gradient(165deg,#2d1b4e 0%,#c0477a 62%,#f7a64a 100%)", ink: "#fff", text: "Shine", font: "font-display italic", tilt: "-rotate-[9deg] translate-y-3" },
  { bg: "linear-gradient(165deg,#0b0b14 0%,#262a52 100%)", ink: "#fff", text: "Be still", sub: "PSALM 46:10", font: "font-display", tilt: "z-10 -translate-y-1" },
  { bg: "linear-gradient(165deg,#ffe3c7 0%,#f59aa8 100%)", ink: "#3a2224", text: "Maya", font: "font-display italic", tilt: "rotate-[9deg] translate-y-3" },
];

/** A wide tile for the home page. */
export function MakerPromoTile() {
  return (
    <a
      href={makerHref("home")}
      className="group relative isolate block overflow-hidden rounded-[24px] bg-elevated ring-1 ring-border/70 transition-shadow duration-300 hover:shadow-[0_24px_60px_-20px_rgb(139_92_246_/_0.55)]"
    >
      {/* Soft colour glow behind the phones, pure CSS so it costs nothing to load. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-90"
        style={{
          backgroundImage:
            "radial-gradient(60% 80% at 85% 30%, rgb(192 71 122 / 0.35), transparent 70%), radial-gradient(55% 70% at 60% 100%, rgb(139 92 246 / 0.35), transparent 70%), radial-gradient(40% 50% at 100% 100%, rgb(247 166 74 / 0.22), transparent 70%)",
        }}
      />
      <span className="grid items-center gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-10 lg:p-8">
        <span className="order-2 min-w-0 lg:order-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium tracking-[0.16em] text-muted uppercase ring-1 ring-white/10">
            <PenLine className="size-3.5" aria-hidden="true" />
            Wallpaper maker
          </span>
          <span className="mt-3 block font-display text-[2rem] leading-[1.05] text-fg sm:text-4xl lg:text-[2.75rem]">
            Make it <em className="bg-gradient-to-r from-[#f59aa8] via-[#e0708c] to-[#f7a64a] bg-clip-text text-transparent">yours</em>.
          </span>
          <span className="mt-2 block max-w-md text-sm leading-relaxed text-muted lg:text-[15px]">
            Put a Bible verse, a quote or a name on a background you love, sized for your phone. Free, no sign-up.
          </span>
          <span className="mt-4 flex flex-wrap gap-1.5" aria-hidden="true">
            {["Bible verse", "Quote", "Name"].map((label) => (
              <span key={label} className="rounded-full bg-surface/80 px-3 py-1.5 text-xs text-fg/85 ring-1 ring-border/70">{label}</span>
            ))}
          </span>
          <span className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-fg px-5 text-sm font-semibold text-bg transition-transform duration-200 group-hover:-translate-y-0.5">
            Start creating
            <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </span>
        <span aria-hidden="true" className="order-1 flex justify-center -space-x-5 pt-2 sm:-space-x-4 lg:order-2 lg:pr-2">
          {SAMPLES.map((sample) => (
            <span
              key={sample.text}
              className={cn(
                "relative flex h-[150px] w-[74px] shrink-0 flex-col items-center rounded-[18px] p-[3px] shadow-[0_18px_40px_-14px_rgb(0_0_0_/_0.8)] ring-1 ring-white/15 transition-transform duration-500 ease-out sm:h-[176px] sm:w-[86px] lg:h-[204px] lg:w-[100px]",
                "bg-[#111]",
                sample.tilt,
              )}
            >
              <span className="relative flex size-full flex-col items-center overflow-hidden rounded-[15px] px-1.5 text-center" style={{ backgroundImage: sample.bg, color: sample.ink }}>
                <span className="mt-1.5 h-[7px] w-6 rounded-full bg-black/80" />
                <span className="mt-2 text-[7px] font-medium opacity-80 lg:text-[8px]">Friday 18</span>
                <span className="text-[19px] font-semibold leading-none tracking-tight sm:text-[22px] lg:text-[26px]">9:41</span>
                <span className="my-auto flex flex-col items-center gap-1">
                  <span className={cn("max-w-full break-words text-[15px] leading-tight sm:text-[17px] lg:text-[20px]", sample.font)}>{sample.text}</span>
                  {sample.sub ? <span className="text-[5px] tracking-[0.18em] opacity-75 sm:text-[6px]">{sample.sub}</span> : null}
                </span>
                <span className="mb-1.5 h-[3px] w-8 rounded-full bg-current opacity-60" />
              </span>
            </span>
          ))}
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
