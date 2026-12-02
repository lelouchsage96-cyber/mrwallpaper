import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { showActionToast } from "@/components/action-toast";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { brand } from "@/lib/brand";
import { splitBannerIntoTiles } from "@/lib/banner-tiles";
import { t } from "@/lib/i18n/en";
import { injectLiveJpeg, injectLiveMov, liveAssetId, zipStore } from "@/lib/live-photo";
import { createAdSession, requestDownload } from "@/lib/server/api";
import type { DeviceType } from "@/lib/device";
import type { AccessType } from "@/lib/types";

type DownloadFile = { data: Uint8Array; filename: string; mime: string };

const GUEST_DOWNLOAD_KEY = "mrwallpapers.download.guest.v1";
let memoryGuestId: string | null = null;

function getGuestDownloadId(): string {
  try {
    const current = window.localStorage.getItem(GUEST_DOWNLOAD_KEY);
    if (current && /^[a-zA-Z0-9_-]{8,64}$/.test(current)) return current;

    const next = `g_${crypto.randomUUID().replaceAll("-", "")}`.slice(0, 64);
    window.localStorage.setItem(GUEST_DOWNLOAD_KEY, next);
    return next;
  } catch {
    if (memoryGuestId) return memoryGuestId;
    const random =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().replaceAll("-", "")
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    memoryGuestId = `g_${random}`.slice(0, 64);
    return memoryGuestId;
  }
}

const OFFLINE_MESSAGE = "You’re offline. Connect to the internet and try again.";

function failureMessage(): string {
  return typeof navigator !== "undefined" && navigator.onLine === false ? OFFLINE_MESSAGE : t.download.failed;
}

function isAndroidDevice(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Fetch the image bytes, trying each source in turn.
 *
 * The first source is normally the CDN object itself, which keeps full-size
 * downloads off the serverless function. If that origin does not allow a
 * cross-origin read, the fetch throws and the proxied URL behind it still
 * works, so nothing breaks while R2 CORS is being set up.
 */
async function fetchBytes(sources: string | Array<string | null | undefined>, attempts = 2): Promise<Uint8Array> {
  const urls = (Array.isArray(sources) ? sources : [sources]).filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  if (urls.length === 0) throw new Error("fetch:no-source");
  let lastError: unknown = new Error("fetch");

  for (const url of urls) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        // Authorization and tracking happen before this fetch. Versioned image
        // bytes can safely reuse the browser/CDN cache, including on retries.
        const res = await fetch(url);
        if (!res.ok) throw new Error(`fetch:${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
      } catch (error) {
        lastError = error;
        if (attempt + 1 < attempts) await wait(350);
      }
    }
  }

  throw lastError;
}

function toBrowserFile(item: DownloadFile): File {
  const copy = new Uint8Array(item.data);
  return new File([copy], item.filename, { type: item.mime });
}

function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isMobileDevice(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
}

function canShareFile(file: File): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  return typeof navigator.canShare !== "function" || navigator.canShare({ files: [file] });
}

function shareWasCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function saveFiles(files: DownloadFile[]): Promise<void> {
  for (const item of files) {
    const file = toBrowserFile(item);
    const objectUrl = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = file.name;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
  }
}

export function DownloadSheet({
  open,
  onClose,
  wallpaperId,
  accessType,
  isPremiumUser,
  isLive = false,
  deviceType = "phone",
  splitTiles = false,
  variant = "wallpaper",
}: {
  open: boolean;
  onClose: () => void;
  wallpaperId: string;
  accessType: AccessType;
  isPremiumUser: boolean;
  isLive?: boolean;
  deviceType?: DeviceType;
  /** Banners: deliver three 3:4 tiles for a pinned 3-post TikTok banner. */
  splitTiles?: boolean;
  /** Changes the after-save instructions; the download itself is the same. */
  variant?: "wallpaper" | "banner";
}) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<"idle" | "saving" | "ready" | "done" | "guide" | "auth" | "error">("idle");
  const [adSessionId, setAdSessionId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [readyFiles, setReadyFiles] = useState<DownloadFile[]>([]);
  const readyFile = readyFiles[0] ?? null;
  const autoStartedRef = useRef(false);

  void accessType;
  void isPremiumUser;

  // Called only after the file was saved or handed to the share sheet, never
  // when the request fails, is rate limited or the share sheet is cancelled.
  // GA4 receives this as `wallpaper_download` (see analytics.ts).
  function recordDownload(delivery: "ios" | "mobile" | "browser", live = false, pack = false) {
    const path = typeof window !== "undefined" ? window.location.pathname : "";
    const contentType = path.startsWith("/pfp") ? "pfp" : path.startsWith("/banner") || variant === "banner" ? "banner" : "wallpaper";
    trackEvent("download", {
      wallpaperId,
      metadata: { device: deviceType, live, pack, delivery, content_type: contentType },
    });
  }

  async function deliverPreparedFile() {
    if (!readyFile) return;

    try {
      if (isIOSDevice()) {
        const files = readyFiles.map(toBrowserFile);
        if (files.every(canShareFile)) {
          try {
            await navigator.share({ files });
            recordDownload("ios");
            setPhase("done");
            return;
          } catch (error) {
            if (shareWasCancelled(error)) return;
          }
        }
      }

      await saveFiles(readyFiles);
      recordDownload(isMobileDevice() ? "mobile" : "browser");
      showActionToast("Download started");
      setPhase("done");
    } catch {
      setPhase("error");
      setMessage(failureMessage());
    }
  }

  async function finish(sessionId?: string, pack = false) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setPhase("error");
      setMessage(OFFLINE_MESSAGE);
      return;
    }
    setPhase("saving");
    setMessage(null);

    try {
      const res = await requestDownload({
        data: {
          wallpaperId,
          source: "details",
          adSessionId: sessionId ?? adSessionId ?? undefined,
          guestId: getGuestDownloadId(),
        },
      });

      if (res.status === "needs_auth") {
        setPhase("auth");
        return;
      }
      if (res.status === "needs_premium") {
        void navigate({ to: "/app" });
        return;
      }
      if (res.status === "needs_ad") {
        if (sessionId) {
          setPhase("error");
          setMessage(t.download.failed);
          return;
        }
        const session = await createAdSession({ data: { wallpaperId } });
        setAdSessionId(session.adSessionId);
        await finish(session.adSessionId, pack);
        return;
      }
      if (res.status === "rate_limited") {
        setPhase("error");
        setMessage(t.download.rateLimited);
        return;
      }
      if (res.status === "error") {
        setPhase("error");
        setMessage(res.message);
        return;
      }

      if (res.isLive && res.stillUrl && res.stillFilename) {
        const [video, still] = await Promise.all([
          fetchBytes([res.cdnUrl, res.url], 2),
          fetchBytes(res.stillUrl, 2),
        ]);
        const id = liveAssetId();
        const mov = injectLiveMov(video, id);
        const jpg = injectLiveJpeg(still, id);

        if (pack) {
          const zip = zipStore([
            { name: res.stillFilename, data: jpg },
            { name: res.filename, data: mov },
          ]);
          const stem = res.filename.replace(/\.[^.]+$/, "");
          await saveFiles([
            { data: zip, filename: `${stem}-iphone-live.zip`, mime: "application/zip" },
          ]);
        } else {
          await saveFiles([
            { data: jpg, filename: res.stillFilename, mime: "image/jpeg" },
            { data: mov, filename: res.filename, mime: "video/quicktime" },
          ]);
        }

        recordDownload(isIOSDevice() ? "ios" : "browser", true, pack);
        showActionToast("Download ready");
        setPhase("guide");
        return;
      }

      const bytes = await fetchBytes([res.cdnUrl, res.url], 2);
      const file: DownloadFile = {
        data: bytes,
        filename: res.filename,
        mime: res.mime || "image/jpeg",
      };
      const files = splitTiles ? await splitBannerIntoTiles(file.data, file.mime, file.filename) : [file];

      if (isMobileDevice()) {
        setReadyFiles(files);
        setPhase("ready");
        showActionToast("Download ready");
        return;
      }

      await saveFiles(files);
      recordDownload("browser");
      showActionToast("Download started");
      onClose();
    } catch {
      setPhase("error");
      setMessage(failureMessage());
    }
  }

  useEffect(() => {
    autoStartedRef.current = false;
  }, [wallpaperId]);

  useEffect(() => {
    if (!open) {
      autoStartedRef.current = false;
      setPhase("idle");
      setMessage(null);
      setAdSessionId(null);
      setReadyFiles([]);
      return;
    }

    if (!isLive && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void finish();
    }
  }, [open, isLive, wallpaperId]);

  if (!open) return null;

  const preparing = !isLive && (phase === "idle" || phase === "saving");
  const ios = isIOSDevice();
  const android = isAndroidDevice();
  const showSupport = phase === "ready" || phase === "done" || phase === "guide";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        className="mw-backdrop absolute inset-0 bg-bg/70"
        aria-label={t.close}
        onClick={() => {
          if (phase !== "saving") onClose();
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-title"
        className="mw-sheet relative z-10 w-full max-w-md rounded-t-[24px] bg-surface p-6 shadow-[var(--shadow-border)] sm:rounded-[24px]"
      >
        <h2 id="download-title" className="font-display text-2xl text-fg">
          {isLive ? t.download.liveTitle : t.download.title}
        </h2>

        {preparing ? (
          <div className="mt-4 flex items-center gap-3 py-4" role="status" aria-live="polite">
            <span
              className="size-5 shrink-0 animate-spin rounded-full border-2 border-border border-t-fg"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm text-muted">Preparing the full-quality file…</p>
              <p className="mt-1 text-xs text-subtle">Keep this open for a moment.</p>
            </div>
          </div>
        ) : phase === "done" && variant === "banner" ? (
          <div className="mt-4 space-y-4">
            {splitTiles ? (
              <>
                <p className="text-sm text-fg">Saved 3 tiles. To make a pinned banner:</p>
                <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
                  <li>Post the tiles as three photo posts: 3-right first, then 2-middle, then 1-left.</li>
                  <li>Pin all three posts on your profile.</li>
                  <li>Check your profile; if the order looks swapped, unpin and pin them again.</li>
                </ol>
              </>
            ) : (
              <>
                <p className="text-sm text-fg">Saved. To use it as your profile banner:</p>
                <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
                  <li>In TikTok, open your profile and tap Edit profile.</li>
                  <li>Set this image as your profile background and adjust the crop.</li>
                  <li>No background option yet? TikTok is still rolling it out; use the 3-tile download instead.</li>
                </ol>
              </>
            )}
            <Button className="w-full" onClick={onClose}>
              {t.done}
            </Button>
          </div>
        ) : phase === "done" ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-fg">Saved. To set it as your wallpaper:</p>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
              {ios ? (
                <>
                  <li>Open Photos and tap the wallpaper.</li>
                  <li>Tap Share, then Use as Wallpaper.</li>
                  <li>Pinch to adjust, then tap Add.</li>
                </>
              ) : android ? (
                <>
                  <li>Open Photos or Gallery and tap the wallpaper.</li>
                  <li>Tap the ⋮ menu, then Set as wallpaper (or Use as).</li>
                  <li>Choose Home screen, Lock screen or both.</li>
                </>
              ) : (
                <>
                  <li>Find the file in your Downloads folder.</li>
                  <li>Open it and use your system’s Set as wallpaper option.</li>
                </>
              )}
            </ol>
            <Button className="w-full" onClick={onClose}>
              {t.done}
            </Button>
          </div>
        ) : phase === "guide" ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-fg">{t.download.saved}</p>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted">
              <li>{t.download.iphone1}</li>
              <li>{t.download.iphone2}</li>
              <li>{t.download.iphone3}</li>
              <li>{t.download.iphone4}</li>
            </ol>
            <Button className="w-full" onClick={onClose}>
              {t.done}
            </Button>
          </div>
        ) : phase === "ready" ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-muted">
              {ios
                ? "Ready. Tap below, then choose Save Image to put it in Photos."
                : "Ready. Tap below to save the wallpaper to your device."}
            </p>
            {message ? <p className="text-sm text-danger">{message}</p> : null}
            <Button className="w-full" onClick={() => void deliverPreparedFile()}>
              {ios ? "Save to Photos" : "Download wallpaper"}
            </Button>
            <Button variant="ghost" className="w-full" onClick={onClose}>
              {t.cancel}
            </Button>
          </div>
        ) : phase === "auth" ? (
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-sm text-fg">
                You’ve used your 3 free downloads in the last 24 hours.
              </p>
              <p className="mt-1 text-sm text-muted">
                Sign in or create a free account for unlimited downloads.
              </p>
            </div>
            <Button
              className="w-full"
              onClick={() =>
                void navigate({ to: "/login", search: { next: `/wallpaper/${wallpaperId}` } })
              }
            >
              Sign in for unlimited downloads
            </Button>
            <Button variant="ghost" className="w-full" onClick={onClose}>
              Not now
            </Button>
          </div>
        ) : phase === "error" ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-danger">{message || t.download.failed}</p>
            <Button className="w-full" onClick={() => void finish()}>
              Try again
            </Button>
            <Button variant="ghost" className="w-full" onClick={onClose}>
              {t.cancel}
            </Button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-muted">{t.download.liveDirect}</p>
            <Button
              className="w-full"
              disabled={phase === "saving"}
              onClick={() => void finish()}
            >
              {phase === "saving" ? t.download.saving : t.download.saveIphone}
            </Button>
            <Button
              variant="secondary"
              className="w-full"
              disabled={phase === "saving"}
              onClick={() => void finish(undefined, true)}
            >
              {t.download.savePack}
            </Button>
            <Button variant="ghost" className="w-full" onClick={onClose}>
              {t.cancel}
            </Button>
          </div>
        )}

        {showSupport ? (
          <p className="mt-4 border-t border-border pt-4 text-center text-xs text-subtle">
            Enjoying {brand.name}?{" "}
            <a
              href={brand.support.kofi}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-muted transition-colors hover:text-fg"
            >
              Support us on Ko-fi
            </a>
          </p>
        ) : null}
      </div>
    </div>
  );
}
