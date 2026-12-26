import { Link, useRouterState } from "@tanstack/react-router";
import { Bell, Bookmark, ChevronLeft, ChevronRight, CircleUserRound, Compass, Home, PanelTop, User } from "lucide-react";
import { useRef } from "react";
import { MwLockup } from "@/components/mw-mark";
import { QuickToolLinks } from "@/components/quick-tools";
import { QuizMark } from "@/components/quiz-mark";
import { SoftLink } from "@/components/soft-link";
import { DesktopSearch } from "@/components/smart-search";
import { brand, HOME_PATH } from "@/lib/brand";
import { t } from "@/lib/i18n/en";
import { isNavActive, navHref } from "@/lib/site-section";
import { cn } from "@/lib/utils";

const items = [
  { to: "/app", label: t.nav.home, icon: Home, exact: true },
  { to: "/app/explore", label: t.nav.explore, icon: Compass },
  { to: "/pfps", label: "PFPs", icon: CircleUserRound },
  { to: "/app/boards", label: t.nav.favorites, icon: Bookmark },
  { to: "/app/profile", label: t.nav.profile, icon: User },
] as const;

function useActivePath() {
  return useRouterState({ select: (s) => s.location.pathname });
}

const browseChipClass =
  "shrink-0 rounded-full border border-border/60 bg-transparent px-3 py-1 text-xs font-medium text-muted transition-colors duration-150 hover:border-fg/15 hover:bg-elevated/70 hover:text-fg";

export function DesktopNav() {
  const pathname = useActivePath();
  const showHomeBrowse = pathname === "/app";
  const browseRef = useRef<HTMLDivElement | null>(null);

  function scrollBrowse(direction: -1 | 1) {
    browseRef.current?.scrollBy({ left: direction * 420, behavior: "smooth" });
  }

  return (
    <nav
      aria-label="Main"
      className="mw-glass mw-glass-nav sticky top-0 z-40 hidden lg:block"
    >
      <div className="mx-auto flex h-16 max-w-[90rem] items-center gap-6 px-6 xl:px-8">
        <Link
          to={HOME_PATH}
          activeOptions={{ exact: true }}
          aria-label={`${brand.name} home`}
          className="shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <MwLockup wordClassName="h-8" />
        </Link>
        <div className="mx-auto min-w-0 max-w-2xl flex-1">
          <DesktopSearch />
        </div>
        <ul className="flex shrink-0 items-center gap-1.5">
          {items.map((item) => {
            const active = isNavActive(pathname, item.to);
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <Link
                  to={navHref(pathname, item.to)}
                  activeOptions={{ exact: "exact" in item && item.exact }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors duration-150 ease-out",
                    active
                      ? "bg-fg text-bg"
                      : "text-muted hover:bg-elevated hover:text-fg",
                  )}
                >
                  <Icon className="size-4" strokeWidth={active ? 2 : 1.7} />
                  {item.label}
                </Link>
              </li>
            );
          })}
          {/* Desktop only: the phone bottom bar is already full at five items. */}
          <li>
            <a
              href="/banners"
              aria-current={isNavActive(pathname, "/banners") ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors duration-150 ease-out",
                isNavActive(pathname, "/banners")
                  ? "bg-fg text-bg"
                  : "text-muted hover:bg-elevated hover:text-fg",
              )}
            >
              <PanelTop className="size-4" strokeWidth={1.7} />
              Banners
            </a>
          </li>
        </ul>
        <QuickToolLinks
          className="size-10 rounded-full text-muted transition-colors hover:bg-elevated hover:text-fg"
          iconClassName="size-4.5"
        />
        <Link
          to="/app/notifications"
          aria-label={t.home.notifications}
          className="grid size-10 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-elevated hover:text-fg"
        >
          <Bell className="size-4.5" strokeWidth={1.7} />
        </Link>
      </div>

      {showHomeBrowse ? (
        <div className="border-t border-border/50 bg-surface/20">
          <div className="mx-auto flex max-w-[90rem] items-center gap-1.5 px-4 py-1.5 xl:px-6">
            <button
              type="button"
              onClick={() => scrollBrowse(-1)}
              aria-label="Scroll browse filters left"
              className="grid size-7 shrink-0 place-items-center rounded-full border border-border/60 bg-transparent text-muted transition-colors hover:bg-elevated hover:text-fg"
            >
              <ChevronLeft className="size-4" />
            </button>
            <div
              ref={browseRef}
              className="flex min-w-0 flex-1 gap-2 overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <Link to="/app/explore" search={{ sort: "latest" }} className={browseChipClass}>
                Fresh
              </Link>
              <Link to="/app/explore" search={{ device: "tablet", sort: "latest" }} className={browseChipClass}>
                iPad &amp; Tablets
              </Link>
              <Link to="/app/explore" search={{ category: "motivational" }} className={browseChipClass}>
                Motivational
              </Link>
              <Link to="/app/explore" search={{ category: "bible-verse" }} className={browseChipClass}>
                Bible Verses
              </Link>
              <Link to="/app/explore" search={{ category: "aesthetic" }} className={browseChipClass}>
                Aesthetic
              </Link>
              <Link to="/app/explore" search={{ category: "amoled" }} className={browseChipClass}>
                AMOLED
              </Link>
              <Link to="/app/explore" search={{ category: "minimal" }} className={browseChipClass}>
                Minimal
              </Link>
              <Link to="/app/explore" search={{ category: "anime" }} className={browseChipClass}>
                Anime
              </Link>
              <Link to="/app/explore" search={{ category: "cars" }} className={browseChipClass}>
                Cars
              </Link>
              <Link to="/app/explore" search={{ category: "nature" }} className={browseChipClass}>
                Nature
              </Link>
              <Link to="/app/explore" search={{ category: "dark" }} className={browseChipClass}>
                Dark
              </Link>
              <Link to="/app/explore" search={{ category: "space" }} className={browseChipClass}>
                Space
              </Link>
            </div>
            <button
              type="button"
              onClick={() => scrollBrowse(1)}
              aria-label="Scroll browse filters right"
              className="grid size-7 shrink-0 place-items-center rounded-full border border-border/60 bg-transparent text-muted transition-colors hover:bg-elevated hover:text-fg"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      ) : null}
    </nav>
  );
}

export function BottomNav() {
  const pathname = useActivePath();
  // The maker has its own Download bar in this corner, so the button stays off there.
  const showQuizButton = !pathname.startsWith("/create");

  return (
    <>
      {showQuizButton ? (
        <SoftLink
          href="/find?from=fab"
          aria-label="Find your wallpaper: a quick guessing game"
          className="mw-fab fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 grid size-13 place-items-center rounded-full bg-brand text-white shadow-[0_10px_28px_-6px_rgb(139_92_246_/_0.7)] ring-1 ring-white/20 transition-transform duration-150 ease-out active:scale-90 lg:hidden"
        >
          <QuizMark className="size-9" />
        </SoftLink>
      ) : null}
      <nav
        aria-label="Main"
        className="mw-glass mw-glass-pill fixed inset-x-3 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-[26px] lg:hidden"
      >
        <ul className="grid grid-cols-5 px-1 py-1">
          {items.map((item) => {
            const active = isNavActive(pathname, item.to);
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <Link
                  to={navHref(pathname, item.to)}
                  activeOptions={{ exact: "exact" in item && item.exact }}
                  aria-current={active ? "page" : undefined}
                  className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-medium transition-transform duration-150 ease-out active:scale-95"
                >
                  <span
                    className={cn(
                      "grid h-7 min-w-12 place-items-center rounded-full transition-[background-color,color,box-shadow] duration-150 ease-out",
                      active
                        ? "bg-brand/15 text-fg ring-1 ring-brand/35"
                        : "text-muted",
                    )}
                  >
                    <Icon className="size-5" strokeWidth={active ? 2 : 1.7} />
                  </span>
                  <span className={active ? "text-fg" : "text-muted"}>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
