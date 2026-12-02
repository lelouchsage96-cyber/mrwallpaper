import type { ErrorComponentProps } from "@tanstack/react-router";
import { RefreshCw, TriangleAlert, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n/en";
import { HOME_PATH } from "@/lib/brand";

const RELOAD_KEY = "mrwallpapers.error-reload";

/**
 * After a deploy, a tab or installed app still running the previous bundle asks
 * for code files that no longer exist. Browsers word that differently.
 */
function isStaleBundleError(message: string): boolean {
  return /dynamically imported module|importing a module script failed|error loading dynamically imported|failed to load module script|chunkloaderror|loading chunk \d+ failed/i.test(
    message,
  );
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error ?? "")).trim();
}

export function AppErrorComponent({ error, reset }: ErrorComponentProps) {
  const message = errorMessage(error);
  const stale = isStaleBundleError(message);
  const [offline, setOffline] = useState(false);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    if (!stale) return;
    // Reload once to pick up the new version; never loop.
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || "0");
      if (Date.now() - last < 30_000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      return;
    }
    setReloading(true);
    window.location.reload();
  }, [stale]);

  const title = reloading || stale ? "Updating to the latest version" : offline ? t.errors.offline : t.errors.generic;
  const body = reloading || stale
    ? "A newer version of the site is live. Reloading gets it."
    : offline
      ? "Check your connection, then try again. Wallpapers you opened recently may still load."
      : "This page didn’t load properly. Trying again usually fixes it.";
  const Icon = stale ? RefreshCw : offline ? WifiOff : TriangleAlert;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg px-6 text-center text-fg">
      <span className={stale ? "text-muted" : "text-danger"} aria-hidden="true">
        <Icon className={`size-10${reloading ? " animate-spin" : ""}`} strokeWidth={2} />
      </span>
      <h1 className="font-display text-2xl">{title}</h1>
      <p className="max-w-md text-sm text-muted">{body}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => (stale ? window.location.reload() : reset())}
          className="grid h-11 place-items-center rounded-full bg-fg px-5 text-sm font-medium text-bg"
        >
          {stale ? "Reload" : t.errors.retry}
        </button>
        <a
          href={HOME_PATH}
          className="grid h-11 place-items-center rounded-full bg-elevated px-5 text-sm font-medium text-fg"
        >
          {t.nav.home}
        </a>
      </div>
      {message && !stale ? (
        <details className="mt-6 max-w-md text-xs text-subtle">
          <summary className="cursor-pointer">Technical details</summary>
          <p className="mt-2 break-words">{message}</p>
        </details>
      ) : null}
    </main>
  );
}
