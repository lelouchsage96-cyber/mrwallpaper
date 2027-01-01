/**
 * A sheet that opens over the page you are on and closes like one in an app:
 * with its own X, the phone's back button or a swipe back.
 *
 * Opening adds one step to the browser's history at the same address. The
 * router never hears of that step, so the page under the sheet keeps its place
 * and nothing loads again. After a reload the sheet opens again, and back still
 * closes it.
 */

const SHEET = "mwSheet";
type Step = { __TSR_key?: string; [SHEET]?: string } | null;

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const step = () => window.history.state as Step;

/** True when a move through the history stays on the page that is showing, so only a sheet opens or closes. */
export function staysHere(next: Step, pageKey: string | undefined): boolean {
  return pageKey !== undefined && next?.__TSR_key === pageKey;
}

/** Runs before the router starts listening. `pageKey` is the router's key for the page that is showing. */
export function watchSheets(pageKey: () => string | undefined): void {
  window.addEventListener(
    "popstate",
    (event) => {
      if (staysHere(event.state as Step, pageKey())) event.stopImmediatePropagation();
      changed();
    },
    { capture: true },
  );
}

export function openSheet(id: string): void {
  // The router wraps history.pushState on the object itself. This is the browser's own.
  History.prototype.pushState.call(window.history, { ...step(), [SHEET]: id }, "");
  changed();
}

export function closeSheet(): void {
  if (sheetNow()) window.history.back();
}

/** The sheet that is open on this page, by the id it was opened with. */
export const sheetNow = (): string | undefined => step()?.[SHEET];

export function onSheetChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
