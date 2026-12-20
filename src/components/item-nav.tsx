import { CircleUserRound, Home, Image as ImageIcon, PanelTop, Sparkles } from "lucide-react";
import { SoftLink } from "@/components/soft-link";
import { HOME_PATH } from "@/lib/brand";

/** Round button beside Back on wallpaper, PFP and banner pages: straight to the home feed. */
export function HomeButton() {
  return (
    <SoftLink
      href={HOME_PATH}
      aria-label="Home"
      title="Home"
      className="mw-glass-button grid size-11 place-items-center rounded-full text-fg"
    >
      <Home className="size-5" strokeWidth={1.75} />
    </SoftLink>
  );
}

const SECTIONS = [
  { id: "wallpapers", href: HOME_PATH, label: "Wallpapers", hint: "For your phone", icon: ImageIcon },
  { id: "pfps", href: "/pfps", label: "PFPs", hint: "Profile pictures", icon: CircleUserRound },
  { id: "banners", href: "/banners", label: "TikTok banners", hint: "Profile backgrounds", icon: PanelTop },
  { id: "create", href: "/create?from=item_page", label: "Make your own", hint: "Your words, your style", icon: Sparkles },
] as const;

/**
 * End of every wallpaper, PFP and banner page: the site's sections as four
 * large tiles, so a visitor who scrolled to the bottom (or arrived from a
 * search) can move on without hunting for a menu.
 */
export function KeepBrowsing({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="Keep browsing" className={`mt-12 ${className}`}>
      <h2 className="font-display text-xl text-fg lg:text-2xl">Keep browsing</h2>
      <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <li key={section.id}>
              <SoftLink
                href={section.href}
                className="flex min-h-16 items-center gap-3 rounded-2xl bg-elevated px-3.5 py-3 ring-1 ring-border/70 transition-colors hover:bg-surface active:scale-[0.99]"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-fg/10 text-fg">
                  <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-fg">{section.label}</span>
                  <span className="block truncate text-xs text-subtle">{section.hint}</span>
                </span>
              </SoftLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
