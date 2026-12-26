import { useEffect, useSyncExternalStore } from "react";
import type { OpsSession } from "@/lib/types";

/**
 * One-tap links in the header for accounts that may open a private page.
 *
 * The server alone decides who gets them (see `getOpsSession`), and the pages
 * check again themselves, so this is only a convenience. The last answer is
 * kept on the device when Profile, which asks anyway, is opened. Showing the
 * links never adds a request or a database read, for anyone, on any page.
 */
export type QuickTool = NonNullable<OpsSession["tools"]>[number];
type Saved = { userId: string; tools: QuickTool[] };

const KEY = "mrwallpapers.quick.v1";
const NONE: QuickTool[] = [];
const listeners = new Set<() => void>();
let saved: Saved | null | undefined;

/** Only links inside this site are ever shown, whatever the device has stored. */
export function parseQuickTools(raw: string | null): Saved | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<Saved> | null;
    if (!value || typeof value.userId !== "string" || !Array.isArray(value.tools)) return null;
    const tools = value.tools.filter(
      (t): t is QuickTool =>
        Boolean(t) && typeof t.href === "string" && /^\/[\w-]/.test(t.href) && typeof t.label === "string" && typeof t.hint === "string",
    );
    return { userId: value.userId, tools };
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
  if (tools?.length) write({ userId, tools });
  else clearQuickTools();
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

/** Drops the links once the app shell knows this account is signed out or another one is in. */
export function useQuickToolsOwner(userId: string | null, known: boolean) {
  useEffect(() => {
    if (known && read() && read()?.userId !== userId) clearQuickTools();
  }, [userId, known]);
}
