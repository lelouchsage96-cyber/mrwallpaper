import { useId } from "react";
import { brand } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { GLOW_MARK_PATH, GLOW_WORD_BOX, GLOW_WORD_PATH } from "@/components/mw-glow-paths";

/**
 * The Glow logo: heavy lowercase letters, bright on top, deep violet below,
 * with a curved band of violet light cutting across them and a soft aura
 * where the light leaves the letters. Everything is drawn in user space so
 * the same recipe serves the wide wordmark and the small "m" tile.
 */
type GlowGeometry = {
  d: string;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  /** Where the band of light meets the left edge, its control point, and the right edge. */
  yA: number;
  yC: number;
  yB: number;
  band: number;
  core: number;
  aura: number;
};

function GlowLetters({ g, uid }: { g: GlowGeometry; uid: string }) {
  const id = (name: string) => `mw-${name}-${uid}`;
  const mid = 0.25 * g.yA + 0.5 * g.yC + 0.25 * g.yB;
  const xm = (g.x0 + g.x1) / 2;
  const curve = `M${g.x0} ${g.yA} Q${xm} ${g.yC} ${g.x1} ${g.yB}`;
  const above = `M${g.x0} ${g.top} H${g.x1} V${g.yB} Q${xm} ${g.yC} ${g.x0} ${g.yA} Z`;
  const pad = g.aura * 3;
  const region = { x: g.x0 - pad, y: g.top - pad, width: g.x1 - g.x0 + 2 * pad, height: g.bottom - g.top + 2 * pad };
  return (
    <>
      <defs>
        <clipPath id={id("clip")}>
          <path d={g.d} />
        </clipPath>
        <linearGradient id={id("top")} x1="0" y1={g.top} x2="0" y2={mid} gradientUnits="userSpaceOnUse">
          <stop offset="0" className="mw-glow-top-a" />
          <stop offset="1" className="mw-glow-top-b" />
        </linearGradient>
        <linearGradient id={id("low")} x1="0" y1={mid} x2="0" y2={g.bottom} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3a288c" />
          <stop offset="0.45" stopColor="#8a7ad6" />
          <stop offset="1" className="mw-glow-low-end" />
        </linearGradient>
        <filter id={id("soft")} filterUnits="userSpaceOnUse" {...region}>
          <feGaussianBlur stdDeviation={g.band / 2} />
        </filter>
        <filter id={id("fine")} filterUnits="userSpaceOnUse" {...region}>
          <feGaussianBlur stdDeviation={g.core / 2.5} />
        </filter>
        <filter id={id("aura")} filterUnits="userSpaceOnUse" {...region}>
          <feGaussianBlur stdDeviation={g.aura} />
        </filter>
        <mask id={id("beam")} maskUnits="userSpaceOnUse" {...region}>
          <path d={curve} stroke="#fff" strokeWidth={g.band * 2.6} fill="none" />
        </mask>
      </defs>
      <g className="mw-glow-aura" filter={`url(#${id("aura")})`}>
        <g mask={`url(#${id("beam")})`}>
          <path d={g.d} fill="#7c5cff" />
        </g>
      </g>
      <g clipPath={`url(#${id("clip")})`}>
        <rect x={g.x0 - 1} y={g.top - 1} width={g.x1 - g.x0 + 2} height={g.bottom - g.top + 2} fill={`url(#${id("low")})`} />
        <path d={above} fill={`url(#${id("top")})`} />
        <path d={curve} stroke="#8f73ff" strokeWidth={g.band} fill="none" filter={`url(#${id("soft")})`} />
        <path d={curve} stroke="#f0eaff" strokeWidth={g.core} fill="none" filter={`url(#${id("fine")})`} />
      </g>
    </>
  );
}

const [wx, wy, ww, wh] = GLOW_WORD_BOX;
const WORD: GlowGeometry = {
  d: GLOW_WORD_PATH,
  x0: wx,
  x1: wx + ww,
  top: wy,
  bottom: wy + wh,
  yA: -34,
  yC: -52,
  yB: -30,
  band: 12,
  core: 3,
  aura: 14,
};

const MARK: GlowGeometry = {
  d: GLOW_MARK_PATH,
  x0: 0,
  x1: 40,
  top: 12,
  bottom: 30,
  yA: 17.7,
  yC: 12.1,
  yB: 18.9,
  band: 3.7,
  core: 0.95,
  aura: 4.3,
};

function useUid() {
  return useId().replace(/[^a-zA-Z0-9_-]/g, "");
}

/** The app mark: a dark rounded tile holding a glowing lowercase "m". */
export function MwMark({ className, decorative = false }: { className?: string; decorative?: boolean }) {
  const uid = useUid();
  return (
    <svg
      viewBox="0 0 40 40"
      width="40"
      height="40"
      fill="none"
      className={cn("mw-mark shrink-0", className)}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : brand.name}
    >
      <rect x="0.5" y="0.5" width="39" height="39" rx="9" fill="#0d0b14" stroke="#ffffff" strokeOpacity="0.14" />
      <GlowLetters g={MARK} uid={uid} />
    </svg>
  );
}

/**
 * The holiday touch on the wordmark: a small Santa hat tipped off the corner of
 * the "m" at Christmas, a small gold firework past the last letter at New Year.
 * Both stay clear of the letters and of the line above the logo. Hidden the rest of the
 * time by `data-holiday` (see styles.css and src/lib/holiday.ts).
 */
function HolidayTouch({ uid }: { uid: string }) {
  const rays = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2;
    const reach = i % 2 ? 9.5 : 14;
    const at = (k: number) => `${(Math.cos(angle) * reach * k).toFixed(1)} ${(Math.sin(angle) * reach * k).toFixed(1)}`;
    return `M${at(0.4)}L${at(1)}`;
  }).join("");
  return (
    <>
      <g className="mw-holiday-christmas" transform="translate(9 -50) rotate(-24) scale(0.56) translate(-26.5 45)">
        <defs>
          <linearGradient id={`mw-hat-${uid}`} x1="0" y1="-96" x2="0" y2="-52" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ff5a5f" />
            <stop offset="1" stopColor="#c4182f" />
          </linearGradient>
        </defs>
        <path d="M2 -53C5 -76 20 -97 41 -96C58 -95 68 -84 70 -68C63 -75 56 -76 51 -73C52 -66 52 -59 51 -53Z" fill={`url(#mw-hat-${uid})`} />
        <rect x="-4" y="-60" width="61" height="15" rx="7.5" className="mw-hat-fur" />
        <circle cx="70" cy="-63" r="9" className="mw-hat-fur" />
      </g>
      <g className="mw-holiday-newyear" transform="translate(587 -66)" stroke="#ffcf6b" strokeWidth="2.8" strokeLinecap="round">
        <path d={rays} />
      </g>
    </>
  );
}

/** "mrwallpaper" in the Glow lettering. Screen readers hear the plain name. */
export function MwWordmark({ className }: { className?: string }) {
  const uid = useUid();
  return (
    <svg
      viewBox={`${wx} ${wy} ${ww} ${wh}`}
      width={ww / 4}
      height={wh / 4}
      fill="none"
      overflow="visible"
      className={cn("mw-wordmark h-7 w-auto shrink-0", className)}
      role="img"
      aria-label={brand.name}
    >
      <GlowLetters g={WORD} uid={uid} />
      <HolidayTouch uid={uid} />
    </svg>
  );
}

/**
 * The header logo. The Glow design is a wordmark on its own; the props stay
 * so existing headers keep working, and wordClassName sets its height.
 */
export function MwLockup({
  className,
  wordClassName,
}: {
  className?: string;
  markClassName?: string;
  wordClassName?: string;
}) {
  return (
    <span className={cn("mw-lockup inline-flex items-center", className)}>
      <MwWordmark className={wordClassName} />
    </span>
  );
}
