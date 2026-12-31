/**
 * In December 2026 one bot made up nearly half of the visitors Google Analytics
 * counted. Every one of its visits was Windows, on a square 1600x1600 screen,
 * with no referrer. Such a visit is not counted, neither by Google nor by our
 * own visitor counter. Nothing is blocked and the page is the same for it.
 */
export function botVisitScript(gaId: string): string {
  return `!function(){try{if(screen.width===1600&&screen.height===1600&&!document.referrer&&/Windows NT/.test(navigator.userAgent)){window.__mwBot=true;window["ga-disable-${gaId}"]=true}}catch(e){}}();`;
}

/** True when the script above marked this visit. */
export function isBotVisit(): boolean {
  return (window as Window & { __mwBot?: boolean }).__mwBot === true;
}
