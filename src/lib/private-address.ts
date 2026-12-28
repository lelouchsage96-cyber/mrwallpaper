/**
 * Some addresses hold something only the visitor should have. The password
 * reset link is the important one: whoever has its token can set a new
 * password for an hour. Google Analytics reads the page address by itself (and
 * the previous address on the next page), so the token has to be gone from the
 * address before Google's script starts, not only from the events we send.
 */
export const RESET_PATH = "/reset-password";
const RESET_KEY = "mrwallpapers.reset-link.v1";

/**
 * Runs first in <head>, before anything from Google: takes the token out of the
 * address and keeps it for this tab only, so reloading the page still works.
 */
export const PRIVATE_ADDRESS_SCRIPT = `!function(){try{if(location.pathname.replace(/\\/+$/,"")!=="${RESET_PATH}")return;var u=new URL(location.href),t=u.searchParams.get("token");if(!t)return;window.__mwResetToken=t;try{sessionStorage.setItem("${RESET_KEY}",t)}catch(e){}u.searchParams.delete("token");history.replaceState(history.state,"",u.pathname+u.search+u.hash)}catch(e){}}();`;

type ResetWindow = Window & { __mwResetToken?: string };

/** The token the script above set aside, if this tab opened a reset link. */
export function readResetToken(): string | null {
  const kept = (window as ResetWindow).__mwResetToken;
  if (kept) return kept;
  try {
    return sessionStorage.getItem(RESET_KEY);
  } catch {
    return null;
  }
}

/** Forgets the token once it is used or known to be no good. */
export function clearResetToken(): void {
  delete (window as ResetWindow).__mwResetToken;
  try {
    sessionStorage.removeItem(RESET_KEY);
  } catch {
    // Nothing kept.
  }
}

/** Sign-in secrets, and the design in a maker share link (it holds what someone typed). */
const PRIVATE_PARAMS = ["token", "code", "state", "email", "d"];

/** A page address that is fine to send to Google Analytics: same page, same utm tags, searches and filters. */
export function publicAddress(href: string): { location: string; path: string } {
  const url = new URL(href);
  // Untouched when nothing is private, so ordinary addresses are counted exactly as before.
  if (PRIVATE_PARAMS.some((name) => url.searchParams.has(name))) {
    for (const name of PRIVATE_PARAMS) url.searchParams.delete(name);
    return { location: url.href, path: `${url.pathname}${url.search}` };
  }
  return { location: href, path: `${url.pathname}${url.search}` };
}
