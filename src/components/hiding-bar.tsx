import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The phone search and filter bar, sticky at the top. Like Explore's, it
 * slides away while you scroll down through the grid and comes back as soon
 * as you scroll up. Small moves are ignored so it doesn't flicker, it always
 * shows near the top, and it stays put while you're typing in it.
 */
export function HidingBar({ children, className }: { children: ReactNode; className?: string }) {
  const [hidden, setHidden] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const maxY = document.documentElement.scrollHeight - window.innerHeight;
        const y = Math.min(Math.max(window.scrollY, 0), Math.max(maxY, 0));
        if (y < 140) {
          setHidden(false);
          lastY = y;
          return;
        }
        const moved = y - lastY;
        if (Math.abs(moved) < 14) return;
        setHidden(moved > 0);
        lastY = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      onFocus={(event) => {
        if (event.target instanceof HTMLInputElement) setFocused(true);
      }}
      onBlur={(event) => {
        if (event.target instanceof HTMLInputElement) setFocused(false);
      }}
      className={cn(
        "sticky top-[env(safe-area-inset-top)] z-30 -mx-4 mt-4 border-y border-border/60 bg-bg/94 px-4 py-3 backdrop-blur-xl transition-transform duration-300 ease-out will-change-transform motion-reduce:transition-none lg:hidden",
        hidden && !focused && "pointer-events-none [transform:translateY(calc(-100%_-_env(safe-area-inset-top)_-_2px))]",
        className,
      )}
    >
      {children}
    </div>
  );
}
