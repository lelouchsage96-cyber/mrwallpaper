import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "at 4:30 PM", or "tomorrow at 9:05 AM", on this person's own clock. */
export function opensAgain(again: number, now = Date.now()): string {
  // Rounded up, so it has really opened by then.
  const time = new Date(Math.ceil(again / 300_000) * 300_000);
  const clock = time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return new Date(now).toDateString() === time.toDateString() ? `at ${clock}` : `tomorrow at ${clock}`;
}

/** A free account has had its day's downloads. What it can do now, and when more open up. */
export function DailyLimit({ daily, again, onClose }: { daily: number; again: number; onClose: () => void }) {
  return (
    <div className="mt-4 space-y-4">
      <div>
        <p className="text-base font-medium text-fg">That’s your {daily} for today. Good taste.</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Your next one opens {opensAgain(again)}. Anything you’ve already saved today, you can save again. With Pro there’s no limit, and you get
          the members-only packs too.
        </p>
      </div>
      <Link
        to="/pro"
        onClick={onClose}
        className="mw-chrome-btn flex min-h-11 w-full items-center justify-center gap-2 rounded-[12px] px-5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Sparkles className="size-4" aria-hidden="true" />
        See Pro
      </Link>
      <Button variant="ghost" className="w-full" onClick={onClose}>
        I’ll wait
      </Button>
    </div>
  );
}
