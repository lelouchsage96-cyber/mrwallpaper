import { useState } from "react";
import { cn } from "@/lib/utils";

/** One thing an admin can switch on for one person, on the Users page. */
export function PersonSwitch({
  label,
  on,
  who,
  onChange,
}: {
  label: string;
  on: boolean;
  who: string;
  onChange: (on: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${label} for ${who}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await onChange(!on).finally(() => setBusy(false));
      }}
      className="flex h-11 items-center justify-between gap-2 rounded-md bg-surface px-3 text-left text-sm leading-tight text-fg disabled:opacity-60"
    >
      {label}
      <span
        aria-hidden
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full transition-colors",
          on ? "bg-brand" : "bg-bg ring-1 ring-border",
        )}
      >
        <span
          className={cn(
            "absolute top-1 size-4 rounded-full shadow transition-[left]",
            on ? "left-5 bg-white" : "left-1 bg-muted",
          )}
        />
      </span>
    </button>
  );
}
