import { measurementAllowed } from "@/lib/consent";

/**
 * Meta Pixel, loaded only after measurement consent.
 *
 * PageView is sent by AnalyticsRouteTracker, once per route change, so the
 * pixel's own History-API listener is switched off (`disablePushState`).
 * Without that, every in-app navigation would be counted twice.
 * Automatic button/metadata collection (`autoConfig`) is off as well.
 *
 * The pixel ID is public (it is visible in every page that loads the pixel),
 * so it lives in a VITE_ variable. Empty = pixel disabled.
 */
export const META_PIXEL_ID: string = (import.meta.env.VITE_META_PIXEL_ID ?? "").trim();

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

/** Private and operator areas never load the pixel. */
const EXCLUDED_PREFIXES = ["/ops", "/studio", "/settings", "/login", "/reset-password", "/submit", "/api"];

export function pixelPathAllowed(pathname: string): boolean {
  return !EXCLUDED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

let initialised = false;

function ensurePixel(): Fbq | null {
  if (typeof window === "undefined" || !META_PIXEL_ID) return null;
  if (!measurementAllowed()) return null;
  if (initialised && window.fbq) return window.fbq;

  if (!window.fbq) {
    // Standard Meta base code, without its automatic PageView.
    const n = function (...args: unknown[]) {
      if (n.callMethod) n.callMethod(...args);
      else n.queue.push(args);
    } as Fbq;
    n.push = n;
    n.loaded = true;
    n.version = "2.0";
    n.queue = [];
    window.fbq = n;
    if (!window._fbq) window._fbq = n;
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(script);
  }

  const fbq = window.fbq;
  fbq.disablePushState = true;
  fbq("set", "autoConfig", false, META_PIXEL_ID);
  fbq("init", META_PIXEL_ID);
  initialised = true;
  return fbq;
}

/** One PageView per route change; called from AnalyticsRouteTracker. */
export function pixelPageView(pathname: string): void {
  if (!pixelPathAllowed(pathname)) return;
  try {
    ensurePixel()?.("track", "PageView");
  } catch {
    // The pixel is optional.
  }
}

/** Fired only after the wallpaper file was actually saved or shared. */
export function pixelWallpaperDownload(params: { wallpaperId: string; contentType: string }): void {
  if (typeof window === "undefined" || !pixelPathAllowed(window.location.pathname)) return;
  try {
    ensurePixel()?.("trackCustom", "WallpaperDownload", {
      content_ids: [params.wallpaperId],
      content_type: params.contentType,
    });
  } catch {
    // The pixel is optional.
  }
}
