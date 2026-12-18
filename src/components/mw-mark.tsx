import { useId } from "react";
import { brand } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * The MrWallpaper mark: a lavender chrome tile (the same banded fill as the
 * site's chrome buttons) holding a bold "M" whose middle dips like two phone
 * screens leaning together, with the brand's four-point sparkle in the corner.
 * Ids are per instance so several marks on one page don't share gradients.
 */
export function MwMark({ className, decorative = false }: { className?: string; decorative?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fill = `mw-fill-${uid}`;
  const gloss = `mw-gloss-${uid}`;
  const ink = `mw-ink-${uid}`;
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
      <defs>
        <linearGradient id={fill} x1="8" y1="2" x2="32" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f7f2ff" />
          <stop offset="0.38" stopColor="#d9c9ff" />
          <stop offset="0.52" stopColor="#ffffff" />
          <stop offset="0.58" stopColor="#b294ff" />
          <stop offset="0.86" stopColor="#7c4dff" />
          <stop offset="1" stopColor="#5b2fd6" />
        </linearGradient>
        <linearGradient id={gloss} x1="20" y1="1" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={ink} x1="20" y1="11" x2="20" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2e1065" />
          <stop offset="1" stopColor="#16072f" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill={`url(#${fill})`} />
      <path d="M3 12 C3 6 6 3 12 3 H28 C34 3 37 6 37 12 V15 C27 19 13 19 3 15 Z" fill={`url(#${gloss})`} />
      <rect x="1.5" y="1.5" width="37" height="37" rx="10.5" stroke="#ffffff" strokeOpacity="0.55" />
      <path
        d="M10.5 29 V13.6 C10.5 12.2 12.2 11.6 13.1 12.7 L20 21.4 L26.9 12.7 C27.8 11.6 29.5 12.2 29.5 13.6 V29"
        stroke={`url(#${ink})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="mw-mark-spark"
        d="M31.5 4.6 C31.9 7 32.6 7.7 35 8.1 C32.6 8.5 31.9 9.2 31.5 11.6 C31.1 9.2 30.4 8.5 28 8.1 C30.4 7.7 31.1 7 31.5 4.6 Z"
        fill="#ffffff"
      />
    </svg>
  );
}

/**
 * "MrWallpaper" set as a wordmark: a small italic "Mr" leaning into
 * "Wallpaper" in the chrome gradient. Screen readers hear the plain name.
 */
export function MwWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("mw-wordmark font-display leading-none", className)}>
      <span className="sr-only">{brand.name}</span>
      <span aria-hidden="true" className="mw-wordmark-mr">Mr</span>
      <span aria-hidden="true" className="mw-chrome-text mw-wordmark-main">Wallpaper</span>
    </span>
  );
}

/** Mark and wordmark together, for headers. */
export function MwLockup({
  className,
  markClassName,
  wordClassName,
}: {
  className?: string;
  markClassName?: string;
  wordClassName?: string;
}) {
  return (
    <span className={cn("mw-lockup inline-flex items-center gap-2.5", className)}>
      <MwMark decorative className={cn("size-9", markClassName)} />
      <MwWordmark className={cn("text-2xl", wordClassName)} />
    </span>
  );
}
