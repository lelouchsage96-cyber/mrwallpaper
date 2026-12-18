import { useEffect, useState } from "react";
import { extractPalette, nearestColour, toHex, type Colour } from "@/lib/colours";
import { cn } from "@/lib/utils";

type Swatch = { hex: string; colour: Colour };

/**
 * The wallpaper's main colours as dots. They are read in the visitor's browser
 * from the preview already on screen (scaled to 40 × 40), so the server does no work. Each
 * dot opens wallpapers in the nearest named colour. The row keeps its height
 * while loading so nothing below it jumps.
 */
export function WallpaperPalette({ src, className }: { src: string; className?: string }) {
  const [swatches, setSwatches] = useState<Swatch[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    const image = new Image();
    // Same URL and request mode as the preview on screen, so the browser reuses
    // the image it already has: no extra request reaches the server. Media is
    // same-origin; a foreign image would make the canvas unreadable, and the row
    // then quietly hides.
    image.decoding = "async";
    image.onload = () => {
      if (cancelled) return;
      try {
        const size = 40;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("no canvas");
        context.drawImage(image, 0, 0, size, size);
        const palette = extractPalette(context.getImageData(0, 0, size, size).data, 5);
        if (palette.length === 0) throw new Error("empty");
        setSwatches(palette.map((rgb) => ({ hex: toHex(rgb), colour: nearestColour(rgb) })));
      } catch {
        setFailed(true);
      }
    };
    image.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    image.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (failed) return null;

  return (
    <div className={cn("flex h-8 items-center gap-2", className)}>
      <span className="text-xs text-subtle">Colours</span>
      <ul className="flex items-center gap-1.5" aria-label="Main colours">
        {swatches
          ? swatches.map((swatch) => (
              <li key={swatch.hex}>
                <a
                  href={`/wallpapers?q=${encodeURIComponent(swatch.colour.query)}`}
                  rel="nofollow"
                  title={`${swatch.hex.toUpperCase()} · more ${swatch.colour.label.toLowerCase()} wallpapers`}
                  aria-label={`More ${swatch.colour.label.toLowerCase()} wallpapers`}
                  className="grid size-8 place-items-center rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span
                    aria-hidden="true"
                    className="size-6 rounded-full ring-1 ring-inset ring-fg/25 shadow-sm"
                    style={{ backgroundColor: swatch.hex }}
                  />
                </a>
              </li>
            ))
          : Array.from({ length: 5 }, (_, index) => (
              <li key={index} aria-hidden="true" className="grid size-8 place-items-center">
                <span className="size-6 animate-pulse rounded-full bg-elevated" />
              </li>
            ))}
      </ul>
    </div>
  );
}
