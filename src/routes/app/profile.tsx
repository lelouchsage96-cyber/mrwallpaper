import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AtSign,
  Bell,
  BookOpen,
  Bookmark,
  ChevronRight,
  Download,
  FileText,
  Flag,
  Globe,
  Info,
  Instagram,
  LogOut,
  Mail,
  MessageSquare,
  Music2,
  Palette,
  Pin,
  Share2,
  ShieldCheck,
  Sparkles,
  Upload,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { authClient, signOut } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Button } from "@/components/ui/button";
import { MwMark } from "@/components/mw-mark";
import { ToolMark } from "@/components/tool-mark";
import { useTheme, type Theme } from "@/components/theme-provider";
import { t } from "@/lib/i18n/en";
import { brand } from "@/lib/brand";
import { listDownloads, listNotifications, updateNotificationPref } from "@/lib/server/api";
import { getOpsSession } from "@/lib/server/ops";
import type { DownloadHistoryItem, OpsSession } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DownloadHistoryList } from "@/components/download-history";
import { showActionToast } from "@/components/action-toast";

export const Route = createFileRoute("/app/profile")({ component: ProfilePage });

function ProfilePage() {
  const { user, isPending, refetch } = useCurrentUserState();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [showOps, setShowOps] = useState(false);
  const [tools, setTools] = useState<NonNullable<OpsSession["tools"]>>([]);
  const [pro, setPro] = useState<OpsSession["pro"]>();
  const [downloads, setDownloads] = useState<DownloadHistoryItem[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [notifyOn, setNotifyOn] = useState(true);
  const [sessionRechecking, setSessionRechecking] = useState(false);
  const sessionRecheckAttempted = useRef(false);

  const userId = user?.id ?? null;
  // Until the one extra session check has run for a signed-out visitor, keep
  // showing the placeholder, so the card never flashes Guest and then a user.
  const checking = isPending || sessionRechecking || (!user && !sessionRecheckAttempted.current);

  useEffect(() => {
    if (isPending || user || sessionRecheckAttempted.current) return;
    sessionRecheckAttempted.current = true;
    setSessionRechecking(true);
    void authClient.getSession({ query: { disableCookieCache: true } })
      .then(async (result) => {
        if (result.data?.user) await refetch();
      })
      .catch(() => undefined)
      .finally(() => setSessionRechecking(false));
  }, [isPending, refetch, user]);

  useEffect(() => {
    if (isPending || !userId) return;
    void getOpsSession()
      .then((s) => {
        setShowOps(s.canModerate || s.canClaim);
        setTools(s.tools ?? []);
        setPro(s.pro);
      })
      .catch(() => undefined);
    void listDownloads()
      .then((r) => setDownloads(r.items))
      .catch(() => undefined);
    void listNotifications()
      .then((r) => setNotifyOn(r.notificationsOn))
      .catch(() => undefined);
  }, [userId, isPending]);

  const themes: { id: Theme; label: string }[] = [
    { id: "system", label: t.profile.themeSystem },
    { id: "dark", label: t.profile.themeDark },
    { id: "light", label: t.profile.themeLight },
  ];

  const legalRows = [
    { slug: "privacy", label: t.profile.privacy, icon: ShieldCheck },
    { slug: "terms", label: t.profile.terms, icon: FileText },
    { slug: "copyright", label: t.profile.copyright, icon: Flag },
    { slug: "guidelines", label: t.profile.guidelines, icon: BookOpen },
  ] as const;

  const socialRows = [
    { href: brand.social.instagram, label: "Instagram", icon: Instagram },
    { href: brand.social.tiktok, label: "TikTok", icon: Music2 },
    { href: brand.social.pinterest, label: "Pinterest", icon: Pin },
    { href: brand.social.x, label: "X", icon: AtSign },
  ] as const;

  const shareSite = async () => {
    const data = { title: brand.name, text: brand.positioning, url: brand.shareBaseUrl };
    try {
      if (typeof navigator.share === "function") {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard.writeText(brand.shareBaseUrl);
      showActionToast("Link copied");
    } catch {
      // The person closed the share sheet; nothing to do.
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pb-8 pt-5 lg:px-0 lg:pt-6">
      <h1 className="font-display text-3xl text-fg lg:hidden">{t.profile.title}</h1>
      <p className="mt-1 text-sm leading-snug text-muted lg:hidden">Your saved picks, downloads and settings, all in one place.</p>

      <section className="mt-5 overflow-hidden rounded-[22px] bg-elevated p-5 ring-1 ring-border lg:mt-0">
        {checking ? (
          // Same height as the signed-out card, which most visitors see, so nothing jumps when it fills in.
          <div aria-hidden>
            <div className="flex h-14 items-center gap-3.5">
              <span className="size-14 shrink-0 animate-pulse rounded-full bg-surface" />
              <span className="flex-1 space-y-2">
                <span className="block h-4 w-24 animate-pulse rounded bg-surface" />
                <span className="block h-3.5 w-48 max-w-full animate-pulse rounded bg-surface" />
              </span>
            </div>
            <div className="mt-4 h-11 animate-pulse rounded-[12px] bg-surface" />
          </div>
        ) : user ? (
          <div className="flex h-14 min-w-0 items-center gap-3.5">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand/15 text-lg font-semibold text-fg ring-2 ring-brand/40">
              {(user.displayName ?? user.primaryEmail ?? "M").charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-lg font-medium text-fg">
                <span className="truncate">{user.displayName ?? t.profile.guest}</span>
                {pro?.active ? <span className="shrink-0 rounded-full bg-[#cdb9ff] px-2 py-0.5 text-[11px] font-semibold text-[#2e1065]">Pro</span> : null}
              </p>
              <p className="truncate text-sm text-muted">{user.primaryEmail}</p>
            </div>
          </div>
        ) : (
          <div className="flex h-14 items-center gap-3.5">
            <MwMark className="size-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-fg">{t.profile.guest}</p>
              <p className="mt-0.5 truncate text-sm text-muted">{t.profile.guestHint}</p>
            </div>
          </div>
        )}
        {!checking && !user ? (
          <Button className="mt-4 w-full" onClick={() => navigate({ to: "/login", search: { next: "/app/profile" } })}>
            {t.auth.signIn}
          </Button>
        ) : null}
      </section>

      {(user ? tools : []).map((tool) => (
        // A page of its own outside this app, so a normal link instead of a router link.
        <a key={tool.href} href={tool.href} className="mt-4 flex items-center gap-3 rounded-[18px] bg-elevated p-4 ring-1 ring-border">
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-brand" aria-hidden>
            <ToolMark className="size-[30px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-fg">{tool.label}</span>
            <span className="text-xs text-muted">{tool.hint}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
        </a>
      ))}

      {user && pro ? (
        <Link to="/pro" className="mt-4 flex items-center gap-3 rounded-[18px] bg-elevated p-4 ring-1 ring-brand/40">
          <span className="mw-chrome-btn grid size-10 shrink-0 place-items-center rounded-[12px]" aria-hidden>
            <Sparkles className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-fg">{pro.active ? "Your Pro packs" : "MrWallpaper Pro"}</span>
            <span className="text-xs text-muted">
              {pro.until
                ? `Open until ${new Date(pro.until).toLocaleDateString("en-US", { month: "long", day: "numeric" })}`
                : pro.status === "declined"
                  ? "Your last payment didn’t go through"
                  : pro.active
                  ? "Every pack, ready to save"
                  : pro.status === "cancelled"
                    ? "Your Pro has ended. Everything you saved is still yours"
                  : `Members-only packs, ${pro.price}`}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
        </Link>
      ) : null}

      <nav aria-label="Your stuff" className="mt-4 grid grid-cols-4 gap-2">
        <QuickTile to="/app/boards" icon={Bookmark} label="Saved" />
        <QuickTile to="/app/downloads" icon={Download} label="Downloads" />
        <QuickTile to="/create" search={{ from: "profile" }} icon={Sparkles} label="Make" accent />
        <QuickTile to="/request" icon={MessageSquare} label="Request" />
      </nav>

      {user && downloads.length > 0 ? (
        <section className="mt-7">
          <div className="mb-2.5 flex items-end justify-between px-1">
            <h2 className="font-sans text-sm font-medium text-muted">Recent downloads</h2>
            <Link to="/app/downloads" className="text-sm text-muted hover:text-fg" aria-label="See all downloads">
              {t.profile.seeHistory}
            </Link>
          </div>
          <DownloadHistoryList items={downloads.slice(0, 3)} />
        </section>
      ) : null}

      <SettingsGroup title={t.profile.appearance} plain>
        <div className="p-2">
          <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-[14px] bg-surface p-1">
            {themes.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={theme === opt.id}
                onClick={() => setTheme(opt.id)}
                className={cn(
                  "h-10 rounded-[11px] text-sm transition-colors",
                  theme === opt.id ? "bg-fg text-bg" : "text-muted hover:text-fg",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </SettingsGroup>

      {user ? (
        <SettingsGroup title="General">
          <li>
            <button
              type="button"
              role="switch"
              aria-checked={notifyOn}
              onClick={async () => {
                const next = !notifyOn;
                setNotifyOn(next);
                try {
                  await updateNotificationPref({ data: { on: next } });
                } catch {
                  setNotifyOn(!next);
                }
              }}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left"
            >
              <RowIcon icon={Bell} />
              <span className="min-w-0 flex-1 text-sm text-fg">{t.profile.notificationsOn}</span>
              <span
                aria-hidden
                className={cn(
                  "relative h-7 w-12 shrink-0 rounded-full transition-colors",
                  notifyOn ? "bg-brand" : "bg-surface ring-1 ring-border",
                )}
              >
                <span
                  className={cn(
                    "absolute top-1 size-5 rounded-full bg-white shadow transition-[left]",
                    notifyOn ? "left-6" : "left-1",
                  )}
                />
              </span>
            </button>
          </li>
          <SettingsRow to="/app/taste" icon={Palette} label={t.profile.taste} hint={t.profile.tasteHint} />
          <SettingsRow to="/submit" icon={Upload} label="Submit a wallpaper" hint="Free publication after a quick review." />
        </SettingsGroup>
      ) : null}

      <SettingsGroup title="Help & feedback">
        <SettingsRow to="/request" search={{ type: "request" }} icon={MessageSquare} label="Request a wallpaper" hint="Tell us what to make next." />
        <SettingsRow to="/request" search={{ type: "feedback" }} icon={Mail} label="Send feedback" />
        <SettingsRow to="/app/faq" icon={Info} label="Questions and answers" />
        <li>
          <button type="button" onClick={() => void shareSite()} className="flex min-h-14 w-full items-center gap-3 px-4 text-left">
            <RowIcon icon={Share2} />
            <span className="min-w-0 flex-1 text-sm text-fg">Share {brand.name}</span>
            <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
          </button>
        </li>
      </SettingsGroup>

      <SettingsGroup title="Follow us">
        {socialRows.map((row) => (
          <li key={row.label}>
            <a href={row.href} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 px-4">
              <RowIcon icon={row.icon} />
              <span className="min-w-0 flex-1 text-sm text-fg">{row.label}</span>
              <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
            </a>
          </li>
        ))}
      </SettingsGroup>

      {user && showOps ? (
        <section className="mt-7 space-y-2">
          <Link to="/ops" className="flex items-center gap-3 rounded-[18px] bg-elevated p-4 ring-1 ring-border">
            <MwMark className="size-10 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-fg">{t.profile.ops}</span>
              <span className="text-xs text-muted">{t.profile.opsHint}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
          </Link>
        </section>
      ) : null}

      <SettingsGroup title="About">
        <SettingsRow to="/about" icon={Globe} label={`About ${brand.name}`} />
        {legalRows.map((row) => (
          <li key={row.slug}>
            <Link to="/legal/$slug" params={{ slug: row.slug }} className="flex min-h-14 items-center gap-3 px-4">
              <RowIcon icon={row.icon} />
              <span className="min-w-0 flex-1 text-sm text-fg">{row.label}</span>
              <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
            </Link>
          </li>
        ))}
      </SettingsGroup>

      {user ? (
        <section className="mt-8 space-y-2">
          <Button
            variant="secondary"
            className="w-full gap-2"
            onClick={() => void signOut().catch(() => undefined)}
          >
            <LogOut className="size-4" aria-hidden />
            {t.auth.signOut}
          </Button>
          {confirmDelete ? (
            <div className="rounded-[16px] border border-danger/25 bg-elevated p-4">
              <p className="text-sm font-medium text-fg">{t.profile.deleteConfirm}</p>
              <p className="mt-1 text-xs leading-5 text-muted">{t.profile.deleteHint}</p>
              {deleteError ? <p className="mt-2 text-xs text-danger">{deleteError}</p> : null}
              <div className="mt-3 flex gap-2">
                <Button
                  variant="danger"
                  className="flex-1"
                  disabled={deleteBusy}
                  onClick={async () => {
                    if (deleteBusy) return;
                    setDeleteBusy(true);
                    setDeleteError("");
                    try {
                      const { error } = await authClient.deleteUser({ callbackURL: "/app" });
                      if (error) throw new Error(error.message || "Could not start account deletion.");

                      const { data: session } = await authClient.getSession({
                        query: { disableCookieCache: true },
                      });
                      if (!session) {
                        window.location.assign("/app");
                        return;
                      }

                      setConfirmDelete(false);
                      showActionToast("Check your email to confirm account deletion.");
                    } catch (error) {
                      setDeleteError(error instanceof Error ? error.message : "Could not start account deletion. Please try again.");
                    } finally {
                      setDeleteBusy(false);
                    }
                  }}
                >
                  {deleteBusy ? "Please wait…" : t.profile.delete}
                </Button>
                <Button
                  variant="ghost"
                  className="flex-1"
                  disabled={deleteBusy}
                  onClick={() => {
                    setConfirmDelete(false);
                    setDeleteError("");
                  }}
                >
                  {t.cancel}
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="mx-auto block min-h-11 px-4 text-sm text-danger"
              onClick={() => {
                setDeleteError("");
                setConfirmDelete(true);
              }}
            >
              {t.profile.delete}
            </button>
          )}
        </section>
      ) : null}

      <p className="mt-10 text-center text-xs text-muted">
        {brand.name} · {brand.tagline}
      </p>
    </div>
  );
}

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-surface text-fg" aria-hidden>
      <Icon className="size-4" />
    </span>
  );
}

function SettingsGroup({ title, plain, children }: { title: string; plain?: boolean; children: ReactNode }) {
  const box = "divide-y divide-border overflow-hidden rounded-[18px] bg-elevated ring-1 ring-border";
  return (
    <section className="mt-7">
      <h2 className="mb-2 px-1 font-sans text-sm font-medium text-muted">{title}</h2>
      {plain ? <div className={box}>{children}</div> : <ul className={box}>{children}</ul>}
    </section>
  );
}

function SettingsRow({
  to,
  search,
  icon,
  label,
  hint,
}: {
  to: "/app/taste" | "/submit" | "/request" | "/app/faq" | "/about";
  search?: { type?: "request" | "feedback" };
  icon: LucideIcon;
  label: string;
  hint?: string;
}) {
  return (
    <li>
      <Link to={to} search={search as never} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
        <RowIcon icon={icon} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-fg">{label}</span>
          {hint ? <span className="mt-0.5 block text-xs leading-snug text-muted">{hint}</span> : null}
        </span>
        <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
      </Link>
    </li>
  );
}

function QuickTile({
  to,
  search,
  icon: Icon,
  label,
  accent,
}: {
  to: "/app/boards" | "/app/downloads" | "/create" | "/request";
  search?: { from: string };
  icon: LucideIcon;
  label: string;
  accent?: boolean;
}) {
  return (
    <Link
      to={to}
      search={search as never}
      className="mw-press flex flex-col items-center gap-1.5 rounded-[18px] bg-elevated px-1 py-3.5 ring-1 ring-border"
    >
      <span
        className={cn(
          "grid size-10 place-items-center rounded-full",
          accent ? "bg-brand text-white" : "bg-surface text-fg",
        )}
        aria-hidden
      >
        <Icon className="size-[18px]" />
      </span>
      <span className="text-xs font-medium text-fg">{label}</span>
    </Link>
  );
}
