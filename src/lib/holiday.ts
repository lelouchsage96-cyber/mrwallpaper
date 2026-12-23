/**
 * The holiday looks: Christmas, then New Year, then the normal site again.
 *
 * The dates live here and nowhere else. Every page carries both looks, hidden,
 * and the visitor's browser picks one from the date before the first paint
 * (`HOLIDAY_BOOT` below, run from the boot script). So a switch needs no
 * deploy, and a cached copy of a page can never show yesterday's look.
 *
 * Kept free of `@/` imports so it runs under `node --test` without a bundler.
 */
export type HolidayLook = "christmas" | "newyear";

/** Midnight, Nepal time. Change a date here to move a switch. */
export const NEW_YEAR_STARTS = "2026-12-26T00:00:00+05:45";
/** The first moment of the normal site again (the holidays end with Sunday, January 3). */
export const HOLIDAYS_END = "2027-01-04T00:00:00+05:45";

const newYearAt = Date.parse(NEW_YEAR_STARTS);
const endAt = Date.parse(HOLIDAYS_END);

/** The look for a moment in time, or null once the holidays are over. */
export function holidayLook(now: number = Date.now()): HolidayLook | null {
  if (now < newYearAt) return "christmas";
  return now < endAt ? "newyear" : null;
}

/** When the look next changes, or null when no change is left. */
export function nextHolidayChange(now: number = Date.now()): number | null {
  if (now < newYearAt) return newYearAt;
  return now < endAt ? endAt : null;
}

/** Whether an item belongs to the Christmas set: the word is in its title or tags. */
export function isChristmasItem(item: { title: string; tags?: string[] | null }): boolean {
  return [item.title, ...(item.tags ?? [])].some((text) => text.toLowerCase().includes("christmas"));
}

/**
 * The items either side of `id` in a list that wraps around, so there is always
 * another one to swipe to. An item outside the list sits before its first one.
 */
export function ringNeighbors<T extends { id: string }>(items: T[], id: string): { previous: T; next: T } | null {
  const others = items.filter((item) => item.id !== id);
  if (others.length === 0) return null;
  const at = items.findIndex((item) => item.id === id);
  const start = at < 0 ? 0 : at;
  return { next: others[start % others.length], previous: others[(start - 1 + others.length) % others.length] };
}

/** Test copies only: the look picked with the preview switch, kept for the visit. */
export const HOLIDAY_PREVIEW_KEY = "mw-holiday-preview";

/**
 * Whether this build carries the preview switch. Set at build time, and never
 * for the live branch, so the live site holds no trace of it.
 */
export const HOLIDAY_PREVIEW: boolean = typeof __HOLIDAY_PREVIEW__ !== "undefined" && __HOLIDAY_PREVIEW__;

/** Runs in <head> before first paint: <html data-holiday="christmas|newyear">, or no attribute. */
export const HOLIDAY_BOOT =
  `!function(){try{var n=Date.now(),l=n<${newYearAt}?"christmas":n<${endAt}?"newyear":"";` +
  (HOLIDAY_PREVIEW ? `l=sessionStorage.getItem(${JSON.stringify(HOLIDAY_PREVIEW_KEY)})||l;` : "") +
  `if(l&&l!=="off")document.documentElement.setAttribute("data-holiday",l)}catch(e){}}();`;
