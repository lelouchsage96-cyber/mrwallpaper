import { useEffect, useState } from "react";

/** The time, looked at again once `next` has come. */
export function useNowAt(next: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const left = next === null ? 0 : next - Date.now();
    // A longer wait than a browser's timer can count is nobody's visit.
    if (left <= 0 || left > 2 ** 31 - 1) return;
    const timer = window.setTimeout(() => setNow(Date.now()), left + 50);
    return () => window.clearTimeout(timer);
  }, [next]);
  return now;
}
