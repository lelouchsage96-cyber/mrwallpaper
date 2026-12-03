import { Check, Download, Smartphone, X } from "lucide-react";
import { useEffect } from "react";
import { qualityLabel, type DownloadSize } from "@/lib/download-sizes";
import { t } from "@/lib/i18n/en";
import { cn, formatBytes } from "@/lib/utils";

/**
 * One row per resolution. `fileSizeBytes` is only known for the original;
 * resized files are smaller and are made in the browser.
 */
export function DownloadSizeList({
  sizes,
  fileSizeBytes,
  onPick,
  className,
}: {
  sizes: DownloadSize[];
  fileSizeBytes: number;
  onPick: (size: DownloadSize) => void;
  className?: string;
}) {
  return (
    <ul className={cn("grid gap-1.5", className)}>
      {sizes.map((size) => {
        const fit = size.id.startsWith("screen-");
        return (
          <li key={size.id}>
            <button
              type="button"
              onClick={() => onPick(size)}
              className={cn(
                "group flex min-h-14 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors",
                fit ? "bg-fg text-bg hover:opacity-90" : "bg-elevated text-fg hover:bg-surface",
              )}
            >
              <span
                className={cn(
                  "grid h-7 min-w-12 shrink-0 place-items-center rounded-lg px-1.5 text-[11px] font-semibold tracking-wide",
                  fit ? "bg-bg/15" : "bg-surface text-muted group-hover:bg-elevated",
                )}
              >
                {fit ? <Smartphone className="size-3.5" aria-hidden="true" /> : qualityLabel(size.width, size.height)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">{size.label}</span>
                  <span className={cn("shrink-0 text-xs tabular-nums", fit ? "text-bg/70" : "text-subtle")}>
                    {size.width} × {size.height}
                  </span>
                </span>
                <span className={cn("mt-0.5 block truncate text-xs", fit ? "text-bg/70" : "text-muted")}>
                  {size.original && fileSizeBytes > 0 ? `${size.hint} · ${formatBytes(fileSizeBytes)}` : size.hint}
                </span>
              </span>
              <Download
                className={cn("size-4 shrink-0", fit ? "text-bg" : "text-muted group-hover:text-fg")}
                aria-hidden="true"
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Bottom sheet on phones for choosing a resolution before downloading. */
export function DownloadSizePicker({
  open,
  onClose,
  sizes,
  fileSizeBytes,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  sizes: DownloadSize[];
  fileSizeBytes: number;
  onPick: (size: DownloadSize) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button type="button" className="mw-backdrop absolute inset-0 bg-bg/70" aria-label={t.close} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-size-title"
        className="mw-sheet relative z-10 flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-[24px] bg-surface pt-6 shadow-[var(--shadow-border)] sm:rounded-[24px]"
      >
        <div className="mx-auto -mt-2 mb-3 h-1 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 px-6">
          <div>
            <h2 id="download-size-title" className="font-display text-2xl text-fg">
              Choose a size
            </h2>
            <p className="mt-1 text-xs text-subtle">Smaller sizes are cropped to fit and download faster.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-fg"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 overflow-y-auto overscroll-contain px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <DownloadSizeList sizes={sizes} fileSizeBytes={fileSizeBytes} onPick={onPick} />
          <p className="mt-3 flex items-center gap-1.5 text-xs text-subtle">
            <Check className="size-3.5" aria-hidden="true" />
            Never upscaled: only sizes this wallpaper can fill are listed.
          </p>
        </div>
      </div>
    </div>
  );
}
