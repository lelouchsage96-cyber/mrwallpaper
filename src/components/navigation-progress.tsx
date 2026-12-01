import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/**
 * A thin bar at the top while an in-app navigation waits on data, so a tap
 * never looks ignored. Appears only after 150 ms, so fast (cached) moves
 * don't flash it.
 */
export function NavigationProgress() {
  const loading = useRouterState({ select: (s) => s.status === "pending" });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!loading) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 150);
    return () => window.clearTimeout(timer);
  }, [loading]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`}
    >
      <div className="mw-nav-progress h-full w-1/3 bg-fg" />
    </div>
  );
}
