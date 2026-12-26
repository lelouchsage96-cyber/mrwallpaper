import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { InstallAppPrompt } from "@/components/install-app-prompt";
import { SiteFooter } from "@/components/site-footer";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { brand } from "@/lib/brand";
import { useQuickToolsOwner } from "@/lib/quick-tools";
import { noindexHead } from "@/lib/seo";
import { ensureProfile, getAppConfig } from "@/lib/server/api";
import { t } from "@/lib/i18n/en";

export const Route = createFileRoute("/app")({
  // Only the app's home page is drawn on the server. It is drawn as a guest from
  // the saved catalogue (see `isPublicCatalogPath`), so it neither wakes Neon nor
  // holds anything personal, and a slow phone shows its pictures seconds sooner.
  // Every other screen in here is noindex and personal: the browser draws those.
  ssr: ({ location }) => location.pathname.replace(/\/+$/, "") === "/app",
  head: () => noindexHead(`${brand.name} app`, "/app"),
  component: AppShell,
});

function AppShell() {
  const { user, isPending, failed } = useCurrentUserState();
  const [maintenance, setMaintenance] = useState(false);
  const userId = user?.id ?? null;
  // Phones: the website footer only on Profile, which already holds settings
  // and legal links. Elsewhere the bottom bar is the end of the screen.
  const onProfile = useRouterState({ select: (st) => st.location.pathname === "/app/profile" });
  useQuickToolsOwner(userId, !isPending && !failed);
  useEffect(() => { if (!isPending && userId) void ensureProfile().catch(() => undefined); }, [userId, isPending]);
  useEffect(() => { void getAppConfig().then((c) => setMaintenance(c.maintenanceMode)).catch(() => undefined); }, []);
  if (maintenance) return <main className="grid min-h-dvh place-items-center px-6 text-center"><p className="max-w-sm font-display text-3xl text-fg">{t.maintenance.title}</p></main>;
  return (
    <div className="min-h-dvh bg-bg pt-[env(safe-area-inset-top)]">
      <DesktopNav />
      <div className="mx-auto max-w-5xl pb-24 lg:max-w-[90rem] lg:pb-12"><Outlet /><div className={`px-4 lg:block lg:px-6 xl:px-8 ${onProfile ? "" : "hidden"}`}><SiteFooter faqHref="/app/faq" /></div></div>
      <InstallAppPrompt />
      <BottomNav />
    </div>
  );
}
