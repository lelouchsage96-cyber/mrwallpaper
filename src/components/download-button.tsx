import { useEffect, useRef, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { downloadShow } from "@/lib/download-show";
import { cn } from "@/lib/utils";

const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The download icon in two layers, so the arrow can dip into its tray. */
function DownloadMark() {
  return (
    <span className="relative size-4 shrink-0" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="mw-dl-tray absolute inset-0 size-full" {...line}>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      </svg>
      <svg viewBox="0 0 24 24" className="mw-dl-drop absolute inset-0 size-full" {...line}>
        <path d="M12 15V3" />
        <path d="m7 10 5 5 5-5" />
      </svg>
    </span>
  );
}

/** A tick that draws itself when it appears. */
export function SavedTick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("mw-dl-tick size-4 shrink-0", className)} {...line} strokeWidth={2.6} aria-hidden="true">
      <path pathLength={1} d="m4.5 12.8 4.9 4.9L19.5 7.2" />
    </svg>
  );
}

/**
 * The site's Download button. While a file is on its way it fills from left to
 * right and the arrow dips into its tray; the tick comes only when the file was
 * really saved. See `downloadShow`.
 */
export function DownloadButton({
  of,
  children,
  className,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, "children" | "disabled"> & {
  /** What this button downloads. */
  of: string;
  children: ReactNode;
}) {
  const step = useSyncExternalStore(downloadShow.subscribe, () => downloadShow.step(of), () => "idle" as const);
  const known = useSyncExternalStore(downloadShow.subscribe, () => downloadShow.progress(of) !== null, () => false);
  const fill = useRef<HTMLSpanElement>(null);
  const busy = step === "busy";

  useEffect(() => {
    const bar = fill.current;
    if (!busy || !bar) return;
    // From the left edge again, without running back from where the last one ended.
    bar.style.transition = "none";
    bar.style.transform = "scaleX(0)";
    void bar.offsetWidth;
    bar.style.transition = "";
    let frame = 0;
    const draw = () => {
      frame = 0;
      bar.style.transform = `scaleX(${downloadShow.progress(of) ?? 0})`;
    };
    const moved = () => {
      frame ||= requestAnimationFrame(draw);
    };
    moved();
    const stop = downloadShow.subscribe(moved);
    return () => {
      stop();
      cancelAnimationFrame(frame);
      if (downloadShow.step(of) === "saved") bar.style.transform = "scaleX(1)";
    };
  }, [busy, of]);

  return (
    <>
      <Button
        className={cn("mw-download-cta", className)}
        data-dl={step}
        data-dl-known={known ? "" : undefined}
        aria-disabled={busy || undefined}
        onClick={busy ? undefined : onClick}
        {...props}
      >
        <span ref={fill} className="mw-dl-fill" aria-hidden="true" />
        <span className="grid min-w-0 grid-cols-[minmax(0,1fr)] place-items-center">
          <span className="mw-dl-go col-start-1 row-start-1 flex min-w-0 max-w-full items-center gap-2">
            <DownloadMark />
            {children}
          </span>
          <span className="mw-dl-saved col-start-1 row-start-1 flex items-center gap-2" aria-hidden="true">
            {step === "saved" ? <SavedTick /> : null}
            Saved
          </span>
        </span>
      </Button>
      <span role="status" className="sr-only">
        {busy ? "Downloading…" : step === "saved" ? "Saved" : ""}
      </span>
    </>
  );
}
