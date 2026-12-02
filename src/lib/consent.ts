/**
 * Measurement consent (Google Analytics storage + Meta Pixel).
 *
 * Policy:
 * - Do Not Track or Global Privacy Control → denied, no banner.
 * - A stored choice always wins.
 * - Visitors whose time zone is in Europe (EEA, UK, Switzerland and neighbours)
 *   must opt in: nothing that sets cookies loads until they press Accept.
 * - Everyone else: measurement is on by default and can be turned off from
 *   "Privacy choices" in the footer.
 *
 * The time zone is used instead of an IP lookup because the HTML shell is
 * cached at the CDN; a per-country response would either break caching or
 * serve one visitor's region to another. The same rules run in the inline
 * <head> script (CONSENT_HEAD_SCRIPT) so Google's consent defaults are set
 * before gtag sends anything.
 *
 * This file must stay free of imports so `node --test` can load it directly.
 */

export const CONSENT_KEY = "mrwallpaper.consent.v1";
export const CONSENT_EVENT = "mrwallpaper:consent";

export type ConsentChoice = "granted" | "denied";
export type ConsentStatus = ConsentChoice | "pending";

/** Atlantic islands that belong to EEA countries or the UK/Iceland. */
const OPT_IN_ATLANTIC = [
  "Atlantic/Azores",
  "Atlantic/Canary",
  "Atlantic/Faroe",
  "Atlantic/Madeira",
  "Atlantic/Reykjavik",
] as const;

export function timeZoneNeedsOptIn(timeZone: string | null | undefined): boolean {
  if (!timeZone) return false;
  if (timeZone.startsWith("Europe/")) return true;
  if (timeZone === "Arctic/Longyearbyen") return true;
  return (OPT_IN_ATLANTIC as readonly string[]).includes(timeZone);
}

export function resolveConsent(input: {
  stored: string | null | undefined;
  timeZone: string | null | undefined;
  doNotTrack: boolean;
  globalPrivacyControl: boolean;
}): ConsentStatus {
  if (input.doNotTrack || input.globalPrivacyControl) return "denied";
  if (input.stored === "granted" || input.stored === "denied") return input.stored;
  return timeZoneNeedsOptIn(input.timeZone) ? "pending" : "granted";
}

type NavigatorWithGpc = Navigator & { globalPrivacyControl?: boolean };

export function readConsent(): ConsentStatus {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "denied";
  let stored: string | null = null;
  let timeZone: string | undefined;
  try {
    stored = window.localStorage.getItem(CONSENT_KEY);
  } catch {
    stored = null;
  }
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timeZone = undefined;
  }
  return resolveConsent({
    stored,
    timeZone,
    doNotTrack: navigator.doNotTrack === "1",
    globalPrivacyControl: (navigator as NavigatorWithGpc).globalPrivacyControl === true,
  });
}

/** True while the visitor has neither accepted nor declined and must be asked. */
export function consentBannerNeeded(): boolean {
  return readConsent() === "pending";
}

export function measurementAllowed(): boolean {
  return readConsent() === "granted";
}

export function saveConsent(choice: ConsentChoice): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // Private mode: the choice still applies for this page.
  }
  try {
    const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
    gtag?.("consent", "update", { analytics_storage: choice });
  } catch {
    // GA is optional.
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: choice }));
}

/** Ask the banner to show again (footer "Privacy choices"). */
export function reopenConsentChoices(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: "reopen" }));
}

/**
 * Inline <head> script: sets Google Consent Mode defaults from the same rules
 * before the gtag config call. Ads storage stays denied: the site runs no
 * Google Ads remarketing.
 */
export const CONSENT_HEAD_SCRIPT = `!function(){try{var s=null;try{s=localStorage.getItem(${JSON.stringify(CONSENT_KEY)})}catch(e){}var z="";try{z=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){}var a=${JSON.stringify(OPT_IN_ATLANTIC)};var eu=z.indexOf("Europe/")===0||z==="Arctic/Longyearbyen"||a.indexOf(z)>=0;var off=navigator.doNotTrack==="1"||navigator.globalPrivacyControl===true;var g=off?"denied":s==="granted"||s==="denied"?s:eu?"denied":"granted";window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments)};gtag("consent","default",{analytics_storage:g,ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",wait_for_update:500})}catch(e){}}();`;
