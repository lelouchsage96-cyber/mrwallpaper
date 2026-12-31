import {
  Battery,
  Activity,
  Globe,
  Images,
  Mail,
  Mic,
  MapPin,
  MessageCircle,
  Music2,
  NotebookPen,
  Phone,
  Settings,
  Users,
  Wallet,
  Wifi,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GlassClock, LockButton, PhoneFrame } from "@/components/phone-parts";
import { clockText } from "@/lib/clock-digits";
import { loadWhenIdle, readLockContrast, type LockContrast } from "@/lib/lock-contrast";
import { t } from "@/lib/i18n/en";
import { cn } from "@/lib/utils";

export type PreviewMode = "lock" | "home";

function clockParts(now: Date | null) {
  const d = now ?? new Date(2000, 0, 1, 9, 41);
  const minutes = d.getMinutes();
  const hours = d.getHours() % 12;
  return {
    minuteDeg: minutes * 6,
    hourDeg: hours * 30 + minutes * 0.5,
  };
}

function AnalogClock({ now, className }: { now: Date | null; className?: string }) {
  const { hourDeg, minuteDeg } = clockParts(now);
  return (
    <span className={cn("mw-clock-face", className)}>
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="mw-clock-tick" style={{ transform: `rotate(${i * 30}deg)` }} />
      ))}
      <span className="mw-clock-hour" style={{ transform: `rotate(${hourDeg}deg)` }} />
      <span className="mw-clock-minute" style={{ transform: `rotate(${minuteDeg}deg)` }} />
      <span className="mw-clock-dot" />
    </span>
  );
}

function CalendarFace({ now }: { now: Date | null }) {
  const d = now ?? new Date(2000, 7, 26);
  return (
    <span className="mw-app-icon mw-app-cal" data-tone="white">
      <span className="mw-cal-month">
        {d.toLocaleDateString(undefined, { month: "short" }).toUpperCase()}
      </span>
      <span className="mw-cal-day">{d.getDate()}</span>
    </span>
  );
}

/** A wide weather widget like the one on recent phones, with made-up sample
    temperatures (no location or weather data is fetched). */
function HomeApp({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="mw-home-app">
      {children}
      <span className="mw-app-label">{label}</span>
    </div>
  );
}

/** Original MrWallpaper icon colours. No real app's logo or colours. */
type IconTone =
  | "white"
  | "sky"
  | "green"
  | "blue"
  | "music"
  | "gray"
  | "camera"
  | "black"
  | "maps"
  | "weather"
  | "notes"
  | "gallery";

/** "colour" looks like real app icons (default); "clear" is frosted glass, so the wallpaper shows through every icon. */
export type IconStyle = "colour" | "clear";



function GlassIcon({ children, tone }: { children: ReactNode; tone?: IconTone }) {
  return (
    <span className="mw-app-icon" data-tone={tone}>
      {children}
    </span>
  );
}

export function DevicePreview({
  src,
  fallbackSrc,
  videoSrc,
  alt,
  mode,
  onModeChange,
  hideToggle = false,
  variant = "phone",
  landscape = false,
  onPreviewClick,
  depthMask,
  contrastSrc,
}: {
  src: string;
  /** A small mask of the wallpaper's subject. When set, the subject is drawn
      again over the lock screen clock, so the clock sits behind it. */
  depthMask?: string | null;
  /** The same picture from this site's own address. Browsers only let a page
      read pixels from there; used when `src` itself can't be read. */
  contrastSrc?: string;
  /** Used when `src` (a resized copy) fails to load, e.g. where the image service is off. */
  fallbackSrc?: string;
  videoSrc?: string | null;
  alt: string;
  mode: PreviewMode;
  onModeChange?: (mode: PreviewMode) => void;
  hideToggle?: boolean;
  /** "laptop" is for landscape wallpapers shown as a desktop background. */
  variant?: "phone" | "tablet" | "laptop";
  landscape?: boolean;
  onPreviewClick?: () => void;
}) {
  const [now, setNow] = useState<Date | null>(null);
  const [plateSrc, setPlateSrc] = useState(src);
  // On a pale wallpaper the lock screen's white date turns dark, as on a real phone.
  const [pale, setPale] = useState<LockContrast | null>(null);
  const readFrom = useRef("");
  // Clear glass icons only: the wallpaper shows through every icon.
  const iconStyle: IconStyle = "clear";

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setPlateSrc(src);
  }, [src]);

  function onPlateError() {
    if (fallbackSrc && plateSrc !== fallbackSrc) {
      setPlateSrc(fallbackSrc);
      return;
    }
    // Only bundled legacy JPGs have an SVG counterpart. Never rewrite remote/R2 JPGs to .svg.
    if (/^\/wallpapers\/[^?]+\.jpg(?:\?.*)?$/i.test(plateSrc)) {
      setPlateSrc(plateSrc.replace(/\.jpg(?=\?|$)/i, ".svg"));
      return;
    }
    if (/^\/wallpapers\/thumbs\/[^?]+\.webp(?:\?.*)?$/i.test(plateSrc)) {
      setPlateSrc(plateSrc.replace(/\/thumbs\/([^/.?]+)\.webp(?=\?|$)/i, "/$1.jpg"));
    }
  }

  // An image that failed before the page became interactive fired its error
  // with no one listening; catch it once the element is attached.
  function checkPlate(el: HTMLImageElement | null) {
    if (el && el.complete && el.naturalWidth === 0 && fallbackSrc && el.getAttribute("src") !== fallbackSrc) onPlateError();
    else if (el && el.complete && variant === "phone") readPlate(el);
  }

  /** Once per picture. */
  function readPlate(el: HTMLImageElement) {
    if (!el.naturalWidth || readFrom.current === el.src) return;
    const key = el.src;
    readFrom.current = key;
    const found = readLockContrast(el);
    setPale(found);
    if (!found && contrastSrc) {
      loadWhenIdle(contrastSrc, (copy) => {
        if (readFrom.current === key) setPale(readLockContrast(copy));
      });
    }
  }

  const time = now
    ? now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "")
    : "9:41";
  const date = now
    ? now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
    : "Wednesday, August 26";

  const shortDate = now
    ? now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }).replace(/,/g, "")
    : "Wed Aug 26";

  const plate = videoSrc ? (
              <video
                src={videoSrc}
                poster={plateSrc}
                className="size-full object-cover"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
              />
            ) : (
              <img
                src={plateSrc}
                alt={alt}
                width={landscape ? 2048 : 1080}
                height={landscape ? 1536 : 1920}
                className="size-full object-cover"
                decoding="async"
                fetchPriority="high"
                onError={onPlateError}
                ref={checkPlate}
              />
            );

  const toggle = hideToggle ? null : (
    <PreviewToggle mode={mode} onModeChange={onModeChange} />
  );

  if (variant === "laptop") {
    return (
      <div>
        <div className="mx-auto w-full max-w-[640px] px-1">
          {/* Lid: thin bezel around a 16:10 screen. */}
          <div className="rounded-t-[18px] rounded-b-[6px] bg-[#0c0c0e] p-[1.6%] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)] ring-1 ring-white/10">
            <div className="relative aspect-[16/10] overflow-hidden rounded-[6px] bg-black" data-icons={iconStyle}>
              {plate}
              {mode === "lock" ? (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center text-on-photo">
                  <p className="mw-lock-date mt-[7%] text-[clamp(10px,1.6vw,14px)]">{date}</p>
                  <p className="mw-lock-clock font-sans text-[clamp(40px,8vw,84px)] leading-none tabular-nums">
                    {time}
                  </p>
                  <span className="mt-auto mb-[6%] size-[clamp(22px,4vw,36px)] rounded-full bg-white/25 ring-1 ring-white/30 backdrop-blur-md" />
                </div>
              ) : (
                <div className="pointer-events-none absolute inset-0 flex flex-col text-white">
                  <div className="flex h-[clamp(14px,2.6vw,20px)] items-center justify-between bg-black/25 px-[2%] text-[clamp(8px,1.2vw,11px)] font-medium backdrop-blur-md">
                    <span className="flex items-center gap-[clamp(6px,1.4vw,12px)] opacity-90">
                      <span className="size-[clamp(6px,1vw,8px)] rounded-full bg-white/80" />
                      <span>File</span>
                      <span>Edit</span>
                      <span>View</span>
                    </span>
                    <span className="flex items-center gap-1.5 tabular-nums opacity-90">
                      <Wifi className="size-[clamp(8px,1.2vw,11px)]" strokeWidth={2.4} />
                      <Battery className="size-[clamp(9px,1.4vw,13px)]" strokeWidth={2.2} />
                      {time}
                    </span>
                  </div>
                  <div className="mt-auto mb-[2.5%] flex justify-center">
                    <div className="flex origin-bottom scale-[0.72] items-center gap-2 rounded-[20px] bg-white/15 p-2 ring-1 ring-white/20 backdrop-blur-xl sm:scale-90">
                      <GlassIcon tone="sky">
                        <Globe className="size-5" strokeWidth={1.8} />
                      </GlassIcon>
                      <GlassIcon tone="blue">
                        <MessageCircle className="size-5" fill="currentColor" strokeWidth={1.6} />
                      </GlassIcon>
                      <GlassIcon tone="gallery">
                        <Images className="size-5" strokeWidth={1.8} />
                      </GlassIcon>
                      <GlassIcon tone="music">
                        <Music2 className="size-5" fill="currentColor" strokeWidth={1.6} />
                      </GlassIcon>
                      <GlassIcon tone="gray">
                        <Settings className="size-5" strokeWidth={1.8} />
                      </GlassIcon>
                    </div>
                  </div>
                </div>
              )}
              {onPreviewClick ? (
                <button
                  type="button"
                  onClick={onPreviewClick}
                  aria-label="View wallpaper full screen"
                  className="absolute inset-0 z-[8] cursor-zoom-in"
                />
              ) : null}
            </div>
          </div>
          {/* Base: a little wider than the lid, with the opening notch. */}
          <div className="relative -mx-[6%] h-[clamp(8px,1.6vw,14px)] rounded-b-[14px] bg-gradient-to-b from-[#2a2a2e] to-[#141416] ring-1 ring-white/10">
            <span className="absolute left-1/2 top-0 h-[40%] w-[14%] -translate-x-1/2 rounded-b-md bg-black/50" />
          </div>
        </div>
        {toggle}
      </div>
    );
  }

  if (variant === "tablet") {
    return (
      <div>
        <div className="px-3">
          <div className={landscape ? "mw-tablet" : "mw-tablet is-portrait"}>
            <div className="mw-tablet-screen" data-icons={iconStyle}>
              {plate}
              <span className="mw-tablet-cam" aria-hidden />
              <div
                className={cn(
                  "pointer-events-none absolute inset-0 flex flex-col transition-opacity duration-200 ease-out",
                  mode === "lock" ? "opacity-100" : "hidden",
                )}
                aria-hidden={mode !== "lock"}
              >
                <p className="mw-lock-date mt-10 text-center text-sm text-on-photo">
                  {date}
                </p>
                <p className="mw-lock-clock mt-1 text-center font-sans text-6xl leading-none text-on-photo tabular-nums sm:text-7xl">
                  {time}
                </p>
                <div className="mt-auto flex flex-col items-center gap-4 pb-3">
                  <span className="mw-tablet-home-bar" />
                </div>
              </div>
              <div
                className={cn(
                  "pointer-events-none absolute inset-0 flex flex-col transition-opacity duration-200 ease-out",
                  mode === "home" ? "opacity-100" : "hidden",
                )}
                aria-hidden={mode !== "home"}
              >
                <div className="mw-home-shade" />
                <div className="h-6 shrink-0" aria-hidden />
                <div className="relative mt-auto flex flex-col items-center gap-2.5 pb-3">
                  <div className="mw-dock">
                    <GlassIcon tone="sky">
                      <Globe className="size-5" strokeWidth={1.8} />
                    </GlassIcon>
                    <GlassIcon tone="blue">
                      <MessageCircle className="size-5" fill="currentColor" strokeWidth={1.6} />
                    </GlassIcon>
                    <GlassIcon tone="gallery">
                      <Images className="size-5" strokeWidth={1.8} />
                    </GlassIcon>
                    <GlassIcon tone="music">
                      <Music2 className="size-5" fill="currentColor" strokeWidth={1.6} />
                    </GlassIcon>
                  </div>
                  <span className="mw-tablet-home-bar" />
                </div>
              </div>
              {onPreviewClick ? (
                <button
                  type="button"
                  onClick={onPreviewClick}
                  aria-label="View wallpaper full screen"
                  className="absolute inset-0 z-[8] cursor-zoom-in"
                />
              ) : null}
            </div>
          </div>
        </div>
        {toggle}
      </div>
    );
  }

  return (
    <div>
      <div className="px-3">
        <div className="mw-phone">
          <PhoneFrame />
          <div className="mw-phone-screen" data-icons={iconStyle}>
            {videoSrc ? (
              <video
                src={videoSrc}
                poster={plateSrc}
                className="size-full object-cover"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
              />
            ) : (
              <img
                src={plateSrc}
                alt={alt}
                width={1080}
                height={1920}
                className="size-full object-cover"
                decoding="async"
                fetchPriority="high"
                onError={onPlateError}
                onLoad={(event) => readPlate(event.currentTarget)}
                ref={checkPlate}
              />
            )}
            <div className="mw-phone-island" aria-hidden />

            <div
              className={cn(
                "pointer-events-none absolute inset-0 z-[4] overflow-hidden transition-opacity duration-200 ease-out",
                mode === "lock" ? "opacity-100" : "hidden",
              )}
              aria-hidden={mode !== "lock"}
            >
              <p className="mw-lock-date-glass" data-dark={pale?.date || undefined}>
                {shortDate}
              </p>
              <div data-pale={pale?.clock || undefined}>
                <GlassClock time={now ? clockText(time, now) : "9:41"} />
              </div>
              {depthMask && now && !videoSrc ? (
                <img
                  src={plateSrc}
                  alt=""
                  aria-hidden
                  className="mw-depth"
                  decoding="async"
                  style={{ WebkitMaskImage: `url(${depthMask})`, maskImage: `url(${depthMask})` }}
                />
              ) : null}
              <LockButton kind="torch" />
              <LockButton kind="camera" />
              <span className="mw-phone-home-bar" />
            </div>

            {/* Home screen laid out like the newest phones: two square widgets,
                three rows of four apps and a dock, with no status bar. Sizes are
                in cqw (share of the screen width), measured from a real one. */}
            <div
              className={cn(
                "mw-ios-home pointer-events-none absolute inset-0 z-[4] overflow-hidden transition-opacity duration-200 ease-out",
                mode === "home" ? "opacity-100" : "hidden",
              )}
              aria-hidden={mode !== "home"}
            >
              <div className="mw-home-shade" />
              <div className="mw-ios-widgets">
                <span className="mw-ios-widget mw-ios-widget-glass" />
                <span className="mw-ios-widget mw-ios-widget-glass" />
              </div>

              {/* Plain see-through glass tiles, like the reference: no symbols
                  or names, so the wallpaper stays the star. */}
              <div className="mw-ios-grid">
                {Array.from({ length: 12 }, (_, i) => (
                  <span key={i} className="mw-glass-tile" />
                ))}
              </div>

              <div className="mw-ios-dock">
                {Array.from({ length: 4 }, (_, i) => (
                  <span key={i} className="mw-glass-tile" />
                ))}
              </div>
            </div>

            {onPreviewClick ? (
              <button
                type="button"
                onClick={onPreviewClick}
                aria-label="View wallpaper full screen"
                className="absolute inset-0 z-[8] touch-manipulation cursor-zoom-in"
              />
            ) : null}
          </div>
        </div>
      </div>
      {toggle}
    </div>
  );
}

function PreviewToggle({
  mode,
  onModeChange,
}: {
  mode: PreviewMode;
  onModeChange?: (mode: PreviewMode) => void;
}) {
  return (
    <div className="mx-auto mt-5 grid max-w-xs grid-cols-2 gap-2">
      {(["lock", "home"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onModeChange?.(m)}
          aria-pressed={mode === m}
          className={cn("h-11 rounded-full text-sm", mode === m ? "bg-fg text-bg" : "bg-elevated text-muted")}
        >
          {m === "lock" ? t.preview.lock : t.preview.home}
        </button>
      ))}
    </div>
  );
}
