import { useEffect, useSyncExternalStore } from "react";
import type { OpsSession } from "@/lib/types";

/**
 * One-tap links in the header for accounts that may open a private page.
 *
 * The server alone decides who gets them (see `getOpsSession`), and the pages
 * check again themselves, so this is only a convenience. The last answer is
 * kept on the device: the links show at once, public pages never ask, and
 * signed-out visitors cause no request at all.
 */
export type QuickTool = NonNullable<OpsSession["tools"]>[number];
type Saved = { userId: string; tools: QuickTool[]; at: number };

const KEY = "mrwallpapers.quick.v1";
const HOUR = 3_600_000;
const NONE: QuickTool[] = [];
const listeners = new Set<() => void>();
let saved: Saved | null | undefined;

/** Ask again after an hour with links, or a day without, so most accounts cost next to nothing. */
export function quickToolsStale(entry: Saved | null, userId: string, now: number): boolean {
  if (!entry || entry.userId !== userId) return true;
  const age = now - entry.at;
  return age < 0 || age > (entry.tools.length > 0 ? HOUR : 24 * HOUR);
}

/** Only links inside this site are ever shown, whatever the device has stored. */
export function parseQuickTools(raw: string | null): Saved | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<Saved> | null;
    if (!value || typeof value.userId !== "string" || typeof value.at !== "number" || !Array.isArray(value.tools)) return null;
    const tools = value.tools.filter(
      (t): t is QuickTool =>
        Boolean(t) && typeof t.href === "string" && /^\/[\w-]/.test(t.href) && typeof t.label === "string" && typeof t.hint === "string",
    );
    return { userId: value.userId, tools, at: value.at };
  } catch {
    return null;
  }
}

function read(): Saved | null {
  if (saved === undefined) {
    try {
      saved = parseQuickTools(localStorage.getItem(KEY));
    } catch {
      saved = null;
    }
  }
  return saved;
}

function write(next: Saved | null) {
  saved = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is off: the links last for this page only.
  }
  for (const listener of listeners) listener();
}

export function saveQuickTools(userId: string, tools: QuickTool[] | undefined) {
  write({ userId, tools: tools ?? [], at: Date.now() });
}

export function clearQuickTools() {
  if (read()) write(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useQuickTools(): QuickTool[] {
  return useSyncExternalStore(subscribe, () => read()?.tools ?? NONE, () => NONE);
}

/** Runs once in the app shell, which already knows who is signed in. */
export function useQuickToolsSync(userId: string | null, isPending: boolean) {
  useEffect(() => {
    if (isPending) return;
    if (!userId) {
      clearQuickTools();
      return;
    }
    if (read() && read()?.userId !== userId) clearQuickTools();
    if (!quickToolsStale(read(), userId, Date.now())) return;
    let cancelled = false;
    void import("@/lib/server/ops")
      .then((ops) => ops.getOpsSession())
      .then((session) => {
        if (!cancelled) saveQuickTools(userId, session.tools);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, isPending]);
}
