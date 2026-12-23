/**
 * Steps back one page, but only within this site. Someone who arrived from a
 * search or a shared link has no earlier page here: returns false, and the
 * caller sends them somewhere useful instead of off the site.
 */
export function stepBackInSite(): boolean {
  let inSite = false;
  try {
    inSite = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
  } catch {
    inSite = false;
  }
  const index = (window.history.state as { __TSR_index?: number } | null)?.__TSR_index;
  if (window.history.length <= 1 || !(inSite || (typeof index === "number" && index > 0))) return false;
  window.history.back();
  return true;
}
