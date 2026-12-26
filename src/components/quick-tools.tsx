import { Smartphone } from "lucide-react";
import { useQuickTools } from "@/lib/quick-tools";

// Links to the private pages this account may open. Everyone else gets nothing.
// They are pages of their own outside this app, so normal links, not router links.

/** Tinted icons for the headers. */
export function QuickToolLinks() {
  return useQuickTools().map((tool) => (
    <a
      key={tool.href}
      href={tool.href}
      aria-label={tool.label}
      title={tool.label}
      className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/20 text-fg ring-1 ring-brand/40 transition-colors hover:bg-brand/35"
    >
      <Smartphone className="size-4.5" strokeWidth={1.75} />
    </a>
  ));
}

/** The same links as the first round shortcuts on the phone home, always in view. */
export function QuickToolShortcuts() {
  return useQuickTools().map((tool) => (
    <li key={tool.href} className="min-w-[4.25rem] flex-1">
      <a
        href={tool.href}
        className="group flex flex-col items-center gap-1.5 rounded-2xl py-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid size-12 place-items-center rounded-full bg-brand/20 text-fg ring-1 ring-brand/40 transition-transform duration-150 ease-out group-active:scale-90">
          <Smartphone className="size-5" strokeWidth={1.75} />
        </span>
        <span className="text-[11px] font-medium leading-tight text-muted group-hover:text-fg">{tool.label}</span>
      </a>
    </li>
  ));
}
