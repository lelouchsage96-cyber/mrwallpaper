import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { brand } from "@/lib/brand";
import { CONSENT_EVENT, consentBannerNeeded, readConsent, saveConsent } from "@/lib/consent";

/**
 * Small measurement-consent bar. Shown automatically only to visitors who must
 * opt in (see src/lib/consent.ts); anyone can reopen it from "Privacy choices"
 * in the footer. Sits above the phone bottom nav and never blocks the page.
 */
export function ConsentBanner() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<string>("pending");

  useEffect(() => {
    if (window.location.pathname.startsWith("/ops")) return;
    if (consentBannerNeeded()) setOpen(true);
    const onEvent = (event: Event) => {
      if ((event as CustomEvent<string>).detail === "reopen") {
        setCurrent(readConsent());
        setOpen(true);
      }
    };
    window.addEventListener(CONSENT_EVENT, onEvent);
    return () => window.removeEventListener(CONSENT_EVENT, onEvent);
  }, []);

  if (!open) return null;

  const choose = (choice: "granted" | "denied") => {
    saveConsent(choice);
    setOpen(false);
  };

  return (
    <div
      role="region"
      aria-label="Privacy choices"
      className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-[18px] bg-surface p-4 text-sm shadow-[var(--shadow-border)] lg:bottom-6"
    >
      <p className="text-fg">
        We use Google Analytics and the Meta Pixel to see which pages and ads bring people here. They set cookies
        only if you allow it.{" "}
        <a href={brand.legal.privacy} className="underline underline-offset-2 hover:text-fg">
          Privacy policy
        </a>
      </p>
      {current !== "pending" ? (
        <p className="mt-1 text-xs text-muted">Currently: {current === "granted" ? "allowed" : "not allowed"}.</p>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="secondary" className="flex-1" onClick={() => choose("denied")}>
          Decline
        </Button>
        <Button size="sm" className="flex-1" onClick={() => choose("granted")}>
          Allow
        </Button>
      </div>
    </div>
  );
}
