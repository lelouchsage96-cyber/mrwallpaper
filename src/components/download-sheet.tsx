import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { showActionToast } from "@/components/action-toast";
import { Button } from "@/components/ui/button";
import { trackEvent, type DownloadKind } from "@/lib/analytics";
import { brand } from "@/lib/brand";
import { resizedDownloadUrl } from "@/lib/image-resize";
import { splitBannerIntoTiles } from "@/lib/banner-tiles";
import { t } from "@/lib/i18n/en";
import { injectLiveJpeg, injectLiveMov, liveAssetId, zipStore } from "@/lib/live-photo";
import { DailyLimit } from "@/components/daily-limit";
import { requestDownload } from "@/lib/server/api";
import type { DeviceType } from "@/lib/device";
import type { DownloadRequestResult } from "@/lib/types";
import { coverCrop, fitsWithoutUpscale, sizedFilename, type DownloadSize } from "@/lib/download-sizes";
import { MakerPromoLine } from "@/components/maker-promo";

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
async function fetchBytes(
  sources: string | Array<string | null | undefined>,
  attempts = 2,
  onProgress?: (fraction: number | null) => void,
): Promise<Uint8Array> {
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
        return await readWithProgress(res, onProgress);
      } catch (error) {
        lastError = error;
        if (attempt + 1 < attempts) await wait(350);
      }
    }
  }

  throw lastError;
}

/** Reads a response body, reporting progress when the size is known. */
async function readWithProgress(
  res: Response,
  onProgress?: (fraction: number | null) => void,
): Promise<Uint8Array> {
  const total = Number(res.headers.get("content-length")) || 0;
  if (!onProgress || !res.body || total <= 0) {
    onProgress?.(null);
    return new Uint8Array(await res.arrayBuffer());
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  onProgress(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(Math.min(1, received / total));
  }
  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Crop and resize the original in the browser to an exact screen size. Large
 * reductions are done in halving steps, which keeps fine detail sharp in
 * browsers whose single-pass scaling is plain bilinear. Returns null when the
 * original is smaller than the target (no upscaling) or the browser can't do it.
 */
async function resizeFile(file: DownloadFile, size: DownloadSize): Promise<DownloadFile | null> {
  if (typeof createImageBitmap !== "function") return null;
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(file.data)], { type: file.mime }));
  try {
    if (!fitsWithoutUpscale(bitmap.width, bitmap.height, size.width, size.height)) return null;
    const crop = coverCrop(bitmap.width, bitmap.height, size.width, size.height);

    let source: CanvasImageSource = bitmap;
    let sx = crop.sx;
    let sy = crop.sy;
    let sw = crop.sw;
    let sh = crop.sh;
    while (sw / 2 >= size.width && sh / 2 >= size.height) {
      const step = document.createElement("canvas");
      step.width = Math.round(sw / 2);
      step.height = Math.round(sh / 2);
      const stepCtx = step.getContext("2d");
      if (!stepCtx) return null;
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = "high";
      stepCtx.drawImage(source, sx, sy, sw, sh, 0, 0, step.width, step.height);
      source = step;
      sx = 0;
      sy = 0;
      sw = step.width;
      sh = step.height;
    }

    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, size.width, size.height);
    const blob = await canvasBlob(canvas, "image/jpeg", 0.92);
    if (!blob) return null;
    return {
      data: new Uint8Array(await blob.arrayBuffer()),
      filename: sizedFilename(file.filename, size),
      mime: "image/jpeg",
    };
  } finally {
    bitmap.close();
  }
}

/** "name.jpg" -> "name-phone.jpg". */
function phoneFilename(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, "") || "mrwallpaper";
  return `${stem}-phone.jpg`;
}

/**
 * Fallback for the phone-size banner when the image service can't help:
 * scale the full file down to `width` in the browser, keeping its shape.
 * Returns null when it is already that narrow.
 */
async function resizeToWidth(file: DownloadFile, width: number): Promise<DownloadFile | null> {
  if (typeof createImageBitmap !== "function") return null;
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(file.data)], { type: file.mime }));
  try {
    if (bitmap.width <= width) return null;
    const height = Math.round((bitmap.height * width) / bitmap.width);
    const target: DownloadSize = {
      id: `${width}x${height}`,
      label: "Phone size",
      hint: "",
      width,
      height,
      original: false,
    };
    const sized = await resizeFile(file, target);
    return sized ? { ...sized, filename: phoneFilename(file.filename) } : null;
  } finally {
    bitmap.close();
  }
}

function haptic() {
  try {
    navigator.vibrate?.(12);
  } catch {
    // Not supported; purely cosmetic.
  }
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

/** Which desktop system's steps to show after saving. */
function desktopSystem(): "mac" | "windows" | "chromeos" | "other" {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/CrOS/.test(ua)) return "chromeos";
  if (/Windows/.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/.test(ua)) return "mac";
  return "other";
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
  isLive = false,
  deviceType = "phone",
  splitTiles = false,
  variant = "wallpaper",
  size = null,
  previewedScreen = null,
  kind,
  phoneWidth = null,
  counted = true,
}: {
  open: boolean;
  onClose: () => void;
  wallpaperId: string;
  isLive?: boolean;
  deviceType?: DeviceType;
  /** Banners: deliver three 3:4 tiles for a pinned 3-post TikTok banner. */
  splitTiles?: boolean;
  /** Changes the after-save instructions; the download itself is the same. */
  variant?: "wallpaper" | "banner";
  /** Wallpapers: a resolution to crop and resize to. Null or original = as uploaded. */
  size?: DownloadSize | null;
  /** The screen the visitor previewed it on, so the steps can point there. */
  previewedScreen?: "lock" | "home" | null;
  /** What is being downloaded, for analytics. Defaults from `variant`. */
  kind?: "wallpaper" | "pfp" | "banner";
  /**
   * Banners: a smaller "phone size" copy this many pixels wide, made by the
   * host's image service so the visitor downloads only the small file.
   * Falls back to the full file, resized in the browser.
   */
  phoneWidth?: number | null;
  /** False for early access and Pro files: members have no limit, and nothing is written down. */
  counted?: boolean;
}) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<"idle" | "saving" | "ready" | "done" | "guide" | "auth" | "limit" | "error">("idle");
  /** A free account's day, and when the next download opens up. */
  const [day, setDay] = useState<{ daily: number | null; again?: number }>({ daily: null });
  const [message, setMessage] = useState<string | null>(null);
  const [readyFiles, setReadyFiles] = useState<DownloadFile[]>([]);
  const readyFile = readyFiles[0] ?? null;
  const autoStartedRef = useRef(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState<"fetch" | "resize">("fetch");
  const resize = size && !size.original ? size : null;

  const baseKind = kind ?? (variant === "banner" ? "banner" : "wallpaper");
  const noun = baseKind === "pfp" ? "profile picture" : baseKind;
  // A download the server has already allowed and counted. "Try again" after a
  // dropped connection reuses it, so one picture never costs two free ones.
  const allowedRef = useRef<{ id: string; result: Extract<DownloadRequestResult, { status: "ok" }> } | null>(null);
  const downloadKind: DownloadKind = baseKind === "banner" && splitTiles ? "banner_tiles" : baseKind;

  function recordDownload(delivery: "ios" | "mobile" | "browser", live = false, pack = false) {
    allowedRef.current = null;
    if (!counted) return;
    trackEvent("download", {
      wallpaperId,
      downloadKind,
      metadata: {
        device: deviceType,
        live,
        pack,
        delivery,
        size: phoneWidth
          ? `phone-${phoneWidth}w`
          : size ? (size.original ? "original" : `${size.width}x${size.height}`) : "original",
      },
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
            haptic();
            setPhase("done");
            return;
          } catch (error) {
            if (shareWasCancelled(error)) return;
          }
        }
      }

      await saveFiles(readyFiles);
      recordDownload(isMobileDevice() ? "mobile" : "browser");
      haptic();
      showActionToast("Download started");
      setPhase("done");
    } catch {
      setPhase("error");
      setMessage(failureMessage());
    }
  }

  async function finish(pack = false) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setPhase("error");
      setMessage(OFFLINE_MESSAGE);
      return;
    }
    setPhase("saving");
    setMessage(null);
    setProgress(null);
    setStage("fetch");

    try {
      const allowed = allowedRef.current?.id === wallpaperId ? allowedRef.current.result : null;
      const res =
        allowed ??
        (await requestDownload({
          data: {
            wallpaperId,
            source: "details",
            guestId: getGuestDownloadId(),
          },
        }));

      if (res.status === "needs_auth") {
        setDay({ daily: res.daily });
        setPhase("auth");
        return;
      }
      if (res.status === "daily_limit") {
        setDay(res);
        setPhase("limit");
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
      allowedRef.current = { id: wallpaperId, result: res };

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

      // Phone-size banners: ask the image service for the small copy first,
      // so a phone downloads a few hundred KB instead of the full original.
      let small: Uint8Array | null = null;
      const smallUrl = phoneWidth ? resizedDownloadUrl(res.cdnUrl, phoneWidth) : null;
      if (smallUrl) small = await fetchBytes(smallUrl, 1, setProgress).catch(() => null);
      const bytes = small ?? (await fetchBytes([res.cdnUrl, res.url], 2, setProgress));
      let file: DownloadFile = {
        data: bytes,
        filename: small && phoneWidth ? phoneFilename(res.filename) : res.filename,
        mime: small ? "image/jpeg" : res.mime || "image/jpeg",
      };
      if (!small && phoneWidth) {
        setStage("resize");
        const sized = await resizeToWidth(file, phoneWidth).catch(() => null);
        if (sized) file = sized;
      }
      if (resize) {
        setStage("resize");
        const sized = await resizeFile(file, resize).catch(() => null);
        if (sized) file = sized;
        else showActionToast("Saving the original size instead");
      }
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
  }, [wallpaperId, size?.id]);

  useEffect(() => {
    if (!open) {
      autoStartedRef.current = false;
      setPhase("idle");
      setMessage(null);
      setReadyFiles([]);
      return;
    }

    if (!isLive && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void finish();
    }
  }, [open, isLive, wallpaperId, size?.id]);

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
        className="mw-sheet relative z-10 w-full max-w-md rounded-t-[24px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-border)] sm:rounded-[24px] sm:pb-6"
      >
        <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />
        <h2 id="download-title" className="font-display text-2xl text-fg">
          {isLive ? t.download.liveTitle : `Download ${noun}`}
        </h2>
        {size ? (
          <p className="mt-1 text-xs text-subtle">
            {size.label} · {size.width} × {size.height}
          </p>
        ) : null}

        {preparing ? (
          <div className="mt-4 py-4" role="status" aria-live="polite">
            <div className="min-w-0">
              <p className="text-sm text-muted">
                {stage === "resize"
                  ? `Fitting it to ${resize?.width} × ${resize?.height}…`
                  : resize
                    ? "Downloading the full-quality original…"
                    : "Preparing the full-quality file…"}
              </p>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-elevated"
                role="progressbar"
                aria-label="Download progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={stage === "fetch" && progress !== null ? Math.round(progress * 100) : undefined}
              >
                <div
                  className={
                    stage === "fetch" && progress !== null
                      ? "h-full rounded-full bg-fg transition-[width] duration-150"
                      : "h-full w-1/3 animate-pulse rounded-full bg-fg/60"
                  }
                  style={stage === "fetch" && progress !== null ? { width: `${Math.max(4, progress * 100)}%` } : undefined}
                />
              </div>
              <p className="mt-2 text-xs text-subtle">Keep this open for a moment.</p>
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
        ) : phase === "done" && baseKind === "pfp" ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-fg">Saved. To use it as your profile picture:</p>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
              <li>Open the app you want it on, then open your profile.</li>
              <li>Tap Edit profile, then your current photo.</li>
              <li>Choose this picture from {ios ? "Photos" : android ? "Photos or Gallery" : "your Downloads folder"} and adjust the crop.</li>
            </ol>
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
                  {previewedScreen ? (
                    <li>Tap Set as Wallpaper Pair to use it on both the lock and home screens.</li>
                  ) : null}
                </>
              ) : android ? (
                <>
                  <li>Open Photos or Gallery and tap the wallpaper.</li>
                  <li>Tap the ⋮ menu, then Set as wallpaper (or Use as).</li>
                  <li>
                    {previewedScreen === "lock"
                      ? "Choose Lock screen (as you previewed it), Home screen or both."
                      : previewedScreen === "home"
                        ? "Choose Home screen (as you previewed it), Lock screen or both."
                        : "Choose Home screen, Lock screen or both."}
                  </li>
                </>
              ) : desktopSystem() === "windows" ? (
                <>
                  <li>Open your Downloads folder.</li>
                  <li>Right-click the wallpaper and choose Set as desktop background.</li>
                  <li>For the lock screen: Settings → Personalization → Lock screen → Picture.</li>
                </>
              ) : desktopSystem() === "mac" ? (
                <>
                  <li>Open your Downloads folder in Finder.</li>
                  <li>Right-click the wallpaper and choose Set Desktop Picture.</li>
                  <li>To fit or fill the screen: System Settings → Wallpaper.</li>
                </>
              ) : desktopSystem() === "chromeos" ? (
                <>
                  <li>Open the Files app and go to Downloads.</li>
                  <li>Right-click the wallpaper and choose Set as wallpaper.</li>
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
                : `Ready. Tap below to save the ${noun} to your device.`}
            </p>
            {message ? <p className="text-sm text-danger">{message}</p> : null}
            <Button className="w-full" onClick={() => void deliverPreparedFile()}>
              {ios ? "Save to Photos" : `Download ${noun}`}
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
                {day.daily
                  ? `Sign in or create a free account for ${day.daily} a day.`
                  : "Sign in or create a free account for unlimited downloads."}
              </p>
            </div>
            <Button
              className="w-full"
              onClick={() =>
                void navigate({ to: "/login", search: { next: `/${baseKind}/${wallpaperId}` } })
              }
            >
              {day.daily ? `Sign in for ${day.daily} a day` : "Sign in for unlimited downloads"}
            </Button>
            <Button variant="ghost" className="w-full" onClick={onClose}>
              Not now
            </Button>
          </div>
        ) : phase === "limit" ? (
          <DailyLimit daily={day.daily ?? 0} again={day.again ?? 0} onClose={onClose} />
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
              onClick={() => void finish(true)}
            >
              {t.download.savePack}
            </Button>
            <Button variant="ghost" className="w-full" onClick={onClose}>
              {t.cancel}
            </Button>
          </div>
        )}

        {showSupport && baseKind === "wallpaper" ? (
          <a
            href={brand.shop.fourthwall}
            target="_blank"
            rel="noreferrer"
            onClick={() => trackEvent("shop_click", { source: "download_sheet", wallpaperId })}
            className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-elevated px-4 py-3 text-sm transition-colors hover:bg-bg"
          >
            <span className="min-w-0">
              <span className="block font-medium text-fg">Like this look?</span>
              <span className="block text-xs text-muted">Shop phone cases & merch</span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-muted">↗</span>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}

        {showSupport && baseKind === "wallpaper" ? <MakerPromoLine /> : null}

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
