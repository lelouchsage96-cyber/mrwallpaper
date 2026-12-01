import { RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { brand } from "@/lib/brand";

/** At most one version check per this interval, however often the app is resumed. */
const CHECK_INTERVAL_MS = 5 * 60_000;

async function liveBuild(): Promise<string | null> {
  try {
    const res = await fetch("/version.json", { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { build?: unknown };
    return typeof body.build === "string" && body.build ? body.build : null;
  } catch {
    return null;
  }
}

/**
 * Offers a refresh when a newer deploy is live.
 *
 * Two signals, because installed iPhone apps rarely see the first one:
 * 1. The service worker changed (controllerchange after an update).
 * 2. `/version.json` reports a different deploy than this bundle was built from.
 *    Checked when the app comes back to the foreground — iOS resumes a home-screen
 *    app from memory without reloading, and does not fire `focus` reliably, so
 *    `visibilitychange` and `pageshow` are what actually run there.
 */
export function AppUpdatePrompt() {
  const [show, setShow] = useState(false);
  const [dismissedBuild, setDismissedBuild] = useState<string | null>(null);
  const [latestBuild, setLatestBuild] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const current = typeof __APP_BUILD__ === "string" ? __APP_BUILD__ : "dev";
    let lastCheck = 0;
    let cancelled = false;

    const check = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCheck < CHECK_INTERVAL_MS) return;
      lastCheck = now;
      if ("serviceWorker" in navigator) {
        void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => undefined);
      }
      if (current === "dev") return;
      const build = await liveBuild();
      if (cancelled || !build || build === current) return;
      setLatestBuild(build);
      setShow(true);
    };

    let hadController = "serviceWorker" in navigator && Boolean(navigator.serviceWorker.controller);
    const onControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      setShow(true);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void check(true);
    };
    const onFocus = () => void check();

    if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    // First check a little after load, off the critical path.
    const timer = window.setTimeout(() => void check(true), 15_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if ("serviceWorker" in navigator) navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  if (!show || (latestBuild && latestBuild === dismissedBuild)) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[85] flex justify-center px-4 lg:bottom-6"
    >
      <div className="flex w-full max-w-md items-center gap-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-[var(--shadow-border)] backdrop-blur-xl">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-fg">A new version of {brand.name} is ready.</p>
          <p className="mt-0.5 text-xs text-muted">Refresh to get the latest wallpapers and fixes.</p>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-fg px-3 text-sm font-medium text-bg"
        >
          <RefreshCw className="size-3.5" />
          Refresh
        </button>
        <button
          type="button"
          onClick={() => {
            setDismissedBuild(latestBuild);
            setShow(false);
          }}
          aria-label="Dismiss update"
          className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-elevated hover:text-fg"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
