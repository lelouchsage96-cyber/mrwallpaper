import { Smartphone } from "lucide-react";
import { useQuickTools } from "@/lib/quick-tools";
import { cn } from "@/lib/utils";

/** Header icons for the private pages this account may open. Draws nothing for everyone else. */
export function QuickToolLinks({ className, iconClassName = "size-5" }: { className?: string; iconClassName?: string }) {
  return useQuickTools().map((tool) => (
    // A page of its own outside this app, so a normal link instead of a router link.
    <a key={tool.href} href={tool.href} aria-label={tool.label} title={tool.label} className={cn("grid shrink-0 place-items-center", className)}>
      <Smartphone className={iconClassName} strokeWidth={1.75} />
    </a>
  ));
}
