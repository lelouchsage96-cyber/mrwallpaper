import { ChevronRight } from "lucide-react";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { SoftLink } from "@/components/soft-link";
import { WallpaperRow } from "@/components/wallpaper-grid";
import { HOLIDAY_PREVIEW, HOLIDAY_PREVIEW_KEY, holidayLook, nextHolidayChange } from "@/lib/holiday";
import type { HolidayCards } from "@/lib/types";
import { cn } from "@/lib/utils";

// Explore opens straight onto the pictures; the catalogue page starts with its filters.
const CHRISTMAS_HREF = "/app/explore?q=christmas&device=phone";
const NEW_YEAR_HREF = "/app/explore?sort=latest";
/** Fewer than this looks empty, so the shelf stays off until there are enough. */
const MIN_SHELF = 4;
/** How many pictures of a row a phone shows before you swipe. */
const ROW_ON_SCREEN = 3;

/** Whether today's look has a row of wallpapers to show. */
export function holidayShelfShown(cards: HolidayCards | null | undefined): boolean {
  const look = holidayLook();
  if (!cards || !look) return false;
  return (look === "christmas" ? cards.christmas : cards.newYear).length >= MIN_SHELF;
}

function applyLook() {
  let look: string | null = holidayLook();
  if (HOLIDAY_PREVIEW) look = sessionStorage.getItem(HOLIDAY_PREVIEW_KEY) || look;
  const root = document.documentElement;
  if (look && look !== "off") root.setAttribute("data-holiday", look);
  else root.removeAttribute("data-holiday");
}

/**
 * The page picks its look before first paint. This changes it in a tab or an
 * installed app that stays open across a switch. It draws nothing.
 */
export function HolidayClock() {
  useEffect(() => {
    let timer = 0;
    const update = () => {
      window.clearTimeout(timer);
      applyLook();
      const next = nextHolidayChange();
      if (next) timer = window.setTimeout(update, Math.min(next - Date.now() + 500, 2 ** 31 - 1));
    };
    // Phones pause timers in the background, so look again on return.
    const onVisible = () => {
      if (document.visibilityState === "visible") update();
    };
    update();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}

function watchLook(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-holiday"] });
  return () => observer.disconnect();
}

/** The look on screen now. Null in the shared server HTML, right after that in the browser. */
export function useHolidayLook(): string | null {
  return useSyncExternalStore(
    watchLook,
    () => document.documentElement.getAttribute("data-holiday"),
    () => null,
  );
}

/** Both banners, one shown at a time by `data-holiday` (see styles.css). */
export function HolidayBanner({ show, className }: { show: boolean; className?: string }) {
  if (!show) return null;
  return (
    <>
      <BannerCard look="christmas" href={CHRISTMAS_HREF} title="Merry Christmas" line="See Christmas wallpapers" className={className} />
      <BannerCard look="newyear" href={NEW_YEAR_HREF} title="Happy New Year" line="Start 2027 with a fresh screen" className={className} />
    </>
  );
}

function BannerCard({
  look,
  href,
  title,
  line,
  className,
}: {
  look: "christmas" | "newyear";
  href: string;
  title: string;
  line: string;
  className?: string;
}) {
  return (
    <SoftLink
      href={href}
      rel="nofollow"
      className={cn(
        `mw-holiday-${look} mw-holiday-card mw-holiday-card-${look}`,
        "group relative flex h-24 items-center overflow-hidden rounded-[20px] px-4 ring-1 ring-white/10 outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-28 lg:px-6",
        className,
      )}
    >
      {look === "christmas" ? <ChristmasScene /> : <NewYearScene />}
      <span className="relative">
        <span className="block font-display text-[1.7rem] leading-none text-white lg:text-4xl">{title}</span>
        <span className="mt-1.5 flex items-center gap-0.5 text-[13px] font-medium text-white/80 group-hover:text-white lg:text-sm">
          {line}
          <ChevronRight className="size-4" aria-hidden="true" />
        </span>
      </span>
    </SoftLink>
  );
}

/** Snowy pines on the right and a string of lights along the top. Drawn, not a picture, so nothing downloads. */
function ChristmasScene() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = `mw-lights-${uid}`;
  const fade = (name: string) => `mw-snow-${name}-${uid}`;
  return (
    <>
      <svg className="absolute inset-y-0 right-0 h-full w-auto" viewBox="0 0 200 96" aria-hidden="true">
        {/* The snow fades in from nothing, so the hill has no edge on the left. */}
        <defs>
          <linearGradient id={fade("back")} x1="10" x2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#c9bdf0" stopOpacity="0" />
            <stop offset="1" stopColor="#c9bdf0" stopOpacity="0.35" />
          </linearGradient>
          <linearGradient id={fade("front")} x1="4" x2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#f3efff" stopOpacity="0" />
            <stop offset="1" stopColor="#f3efff" />
          </linearGradient>
        </defs>
        <circle cx="106" cy="36" r="9" fill="#fff4d6" opacity="0.92" />
        <circle cx="106" cy="36" r="16" fill="#fff4d6" opacity="0.1" />
        {/* These stay put, for phones set to reduce motion. */}
        <g className="mw-snow-still" fill="#fff" opacity="0.7">
          <circle cx="24" cy="40" r="1.3" />
          <circle cx="48" cy="26" r="1" />
          <circle cx="66" cy="52" r="1.4" />
          <circle cx="158" cy="44" r="1.2" />
          <circle cx="112" cy="62" r="1.2" />
          <circle cx="182" cy="26" r="1.2" />
          <circle cx="40" cy="62" r="1" />
        </g>
        <path d="M10 96C40 95 66 82 98 78C136 73 164 70 200 76V96Z" fill={`url(#${fade("back")})`} />
        <Pine x={86} y={36} s={0.86} />
        <Pine x={178} y={30} s={0.98} />
        <Pine x={132} y={24} s={1.12} />
        <path d="M4 96C44 96 74 90 112 85C150 80 176 82 200 86V96Z" fill={`url(#${fade("front")})`} />
      </svg>
      <svg className="absolute inset-x-0 top-0 h-5 w-full" aria-hidden="true">
        <defs>
          <pattern id={id} width="104" height="20" patternUnits="userSpaceOnUse">
            <path d="M0 1Q26 11 52 1Q78 11 104 1" stroke="#fff" strokeOpacity="0.28" fill="none" />
            <Bulb x={13} y={5} c="#ffd36b" />
            <Bulb x={39} y={5} c="#ff7a7a" />
            <Bulb x={65} y={5} c="#7fe0a7" />
            <Bulb x={91} y={5} c="#b9a0ff" />
          </pattern>
        </defs>
        <rect width="100%" height="20" fill={`url(#${id})`} />
      </svg>
      <span className="mw-snowfall" aria-hidden="true">
        <span className="mw-snow-far" />
        <span className="mw-snow-near" />
      </span>
    </>
  );
}

function Bulb({ x, y, c }: { x: number; y: number; c: string }) {
  return (
    <>
      <circle cx={x} cy={y + 4} r="5.5" fill={c} opacity="0.22" />
      <ellipse cx={x} cy={y + 4} rx="2.2" ry="3" fill={c} />
    </>
  );
}

function Pine({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-2.5" y="50" width="5" height="10" fill="#3b2330" />
      <path d="M0 22L20 52H-20Z" fill="#17563f" />
      <path d="M0 10L16 36H-16Z" fill="#1d6b4d" />
      <path d="M0 -4L11 19H-11Z" fill="#24805b" />
      <path d="M0 -4L5.6 7.8Q2.6 5.6 0 8.4Q-2.6 5.6 -5.6 7.8ZM-16 36L-9.6 25.6Q-7.4 31.4 -16 36ZM16 36L9.6 25.6Q7.4 31.4 16 36ZM-20 52L-12.8 41.2Q-10 47.8 -20 52ZM20 52L12.8 41.2Q10 47.8 20 52Z" fill="#fff" opacity="0.92" />
    </g>
  );
}

/** Gold, violet and pink fireworks over a midnight sky. */
function NewYearScene() {
  return (
    <svg className="absolute inset-y-0 right-0 h-full w-auto" viewBox="0 0 200 96" aria-hidden="true">
      <Burst x={136} y={50} r={34} c="#ffd98a" n={16} />
      <Burst x={76} y={30} r={16} c="#c4b5fd" n={12} />
      <Burst x={184} y={26} r={13} c="#ff9fb8" n={12} />
      <g fill="#fff" opacity="0.7">
        <circle cx="34" cy="24" r="1" />
        <circle cx="54" cy="62" r="1.2" />
        <circle cx="100" cy="14" r="1" />
        <circle cx="84" cy="76" r="0.9" />
        <circle cx="182" cy="66" r="1.1" />
      </g>
    </svg>
  );
}

function Burst({ x, y, r, c, n }: { x: number; y: number; r: number; c: string; n: number }) {
  let rays = "";
  const dots: Array<[number, number]> = [];
  for (let i = 0; i < n; i += 1) {
    const angle = (i / n) * Math.PI * 2;
    const reach = i % 2 ? r * 0.72 : r;
    const at = (k: number) => `${(Math.cos(angle) * reach * k).toFixed(1)} ${(Math.sin(angle) * reach * k).toFixed(1)}`;
    rays += `M${at(0.3)}L${at(0.84)}`;
    dots.push([Number((Math.cos(angle) * reach).toFixed(1)), Number((Math.sin(angle) * reach).toFixed(1))]);
  }
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} fill={c} opacity="0.08" />
      <path d={rays} stroke={c} strokeWidth="1.3" strokeLinecap="round" opacity="0.85" />
      {dots.map(([dx, dy]) => (
        <circle key={`${dx} ${dy}`} cx={dx} cy={dy} r="1.4" fill={c} />
      ))}
    </g>
  );
}

/**
 * The holiday wallpapers, as a row to swipe. New Year has its own row, which
 * shows up by itself once enough New Year wallpapers have been uploaded.
 */
export function HolidayShelf({
  cards,
  className,
  onTop = false,
}: {
  cards: HolidayCards | null | undefined;
  className?: string;
  /** The first pictures on the screen: load what shows first, the rest after. */
  onTop?: boolean;
}) {
  if (!cards) return null;
  // Both rows are in the page and CSS shows one, so only that one may load first.
  const look = onTop ? holidayLook() : null;
  return (
    <>
      <Shelf look="christmas" title="Christmas wallpapers" href={CHRISTMAS_HREF} items={cards.christmas} className={className} onTop={look === "christmas"} />
      <Shelf look="newyear" title="New Year wallpapers" href="/app/explore?q=new+year&device=phone" items={cards.newYear} className={className} onTop={look === "newyear"} />
    </>
  );
}

function Shelf({
  look,
  title,
  href,
  items,
  className,
  onTop,
}: {
  look: "christmas" | "newyear";
  title: string;
  href: string;
  items: HolidayCards["christmas"];
  className?: string;
  onTop: boolean;
}) {
  if (items.length < MIN_SHELF) return null;
  return (
    <section aria-label={title} className={cn(`mw-holiday-${look}`, className)}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="font-display text-xl text-fg md:text-2xl">{title}</h2>
        <SoftLink
          href={href}
          rel="nofollow"
          aria-label={`See all ${title}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-medium text-muted hover:text-fg"
        >
          See all
          <ChevronRight className="size-4" aria-hidden="true" />
        </SoftLink>
      </div>
      <WallpaperRow items={items} label={title} eager={onTop ? ROW_ON_SCREEN : 0} />
    </section>
  );
}

const PREVIEW_CHOICES = [
  { id: "christmas", label: "Christmas" },
  { id: "newyear", label: "New Year" },
  { id: "off", label: "Normal" },
] as const;

/** Test copies only: switch between the looks without waiting for the date. */
export function HolidayPreviewSwitch() {
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    setPicked(document.documentElement.getAttribute("data-holiday") ?? "off");
  }, []);
  return (
    <div
      role="group"
      aria-label="Preview a look"
      className="fixed left-3 z-50 flex gap-1 rounded-full bg-black/85 p-1 text-white shadow-lg ring-1 ring-white/25 bottom-[calc(5.4rem+env(safe-area-inset-bottom))] lg:bottom-4"
    >
      {PREVIEW_CHOICES.map((choice) => (
        <button
          key={choice.id}
          type="button"
          aria-pressed={picked === choice.id}
          onClick={() => {
            sessionStorage.setItem(HOLIDAY_PREVIEW_KEY, choice.id);
            setPicked(choice.id);
            applyLook();
          }}
          className={cn("h-9 rounded-full px-3 text-xs font-medium", picked === choice.id ? "bg-white text-black" : "text-white/80")}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
