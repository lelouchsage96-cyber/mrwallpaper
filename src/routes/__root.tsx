import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AppUpdatePrompt } from "@/components/app-update-prompt";
import { NavigationProgress } from "@/components/navigation-progress";
import { AnalyticsRouteTracker } from "@/lib/analytics";
import { AuthProvider } from "@/lib/auth/provider";
import { ActionToastViewport } from "@/components/action-toast";
import { HolidayClock, HolidayPreviewSwitch } from "@/components/holiday";
import { NotFoundPage } from "@/components/not-found-page";
import { ThemeProvider } from "@/components/theme-provider";
import { BOOT_SCRIPT, STORAGE_SCRIPT } from "@/lib/boot-script";
import { botVisitScript } from "@/lib/bot-visit";
import { AppErrorComponent } from "@/lib/error-component";
import { knownClosed } from "@/lib/pro/held";
import { PRIVATE_ADDRESS_SCRIPT } from "@/lib/private-address";
import appCss from "../styles.css?url";

// Root metadata is intentionally static. Reading these values from Postgres on
// every cold SSR request meant arbitrary crawler/404 traffic could wake Neon.
// Keep the public shell database-free; update these deployment constants only
// when the site-wide analytics/verification settings actually change.
const PUBLIC_SEO = {
  gaId: "G-MJHJ2F7NLL",
  gscVerification: "",
  ogImage: "/og-v2.jpg",
} as const;

/**
 * The served stylesheet. The browser build names it assets/styles.css (see
 * vite.config.ts); the server build's own copy has another hash and isn't
 * served, so the server render links the fixed name. The deploy id in the
 * query keeps caches from holding an old stylesheet after a deploy.
 */
function stylesheetHref(): string {
  const href = import.meta.env.SSR ? "/assets/styles.css" : appCss;
  return `${href}?v=${encodeURIComponent(__APP_BUILD__)}`;
}

export const Route = createRootRoute({
  errorComponent: AppErrorComponent,
  notFoundComponent: NotFoundPage,
  head: () => {
    const seo = PUBLIC_SEO;
    const meta = [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#0b0a10" },
      { name: "application-name", content: "MrWallpaper" },
      { name: "p:domain_verify", content: "32373938e8bff82b92f68399186a6b17" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "MrWallpaper" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "msapplication-config", content: "/browserconfig.xml" },
      { name: "msapplication-TileColor", content: "#0a0a0b" },
      { name: "msapplication-TileImage", content: "/mrwallpaper-icon-192-v21.png" },
    ] as Array<Record<string, string>>;
    if (seo.gscVerification) meta.push({ name: "google-site-verification", content: seo.gscVerification });
    const scripts: Array<Record<string, string>> = [];
    if (seo.gaId) {
      scripts.push({ async: "true", src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(seo.gaId)}` });
      scripts.push({ children: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${seo.gaId}',{anonymize_ip:true,send_page_view:false});` });
    }
    if (__DEPLOY_TARGET__ === "vercel") {
      scripts.push({ children: "window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};" });
      scripts.push({ defer: "true", src: "/_vercel/insights/script.js" });
    }
    return {
      meta,
      scripts,
      links: [
        { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
        { rel: "apple-touch-icon", type: "image/png", sizes: "180x180", href: "/apple-touch-icon.png?v=21" },
        { rel: "apple-touch-icon-precomposed", type: "image/png", sizes: "180x180", href: "/apple-touch-icon.png?v=21" },
        { rel: "stylesheet", href: stylesheetHref() },
        { rel: "manifest", href: "/manifest.webmanifest?v=21" },
        { rel: "sitemap", type: "application/xml", href: "/sitemap.xml" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Outfit:wght@300;400;500;600&display=optional" },
      ],
    };
  },
  component: RootDocument,
});

const PWA_BOOT_SCRIPT = `
(function(){
  try {
    window.addEventListener('beforeinstallprompt', function(event) { window.__mrWallpapersInstallPrompt = event; });
    window.addEventListener('appinstalled', function() { window.__mrWallpapersInstallPrompt = null; });
    window.addEventListener('vite:preloadError', function(event) {
      // Something loaded ahead of time. Nobody is waiting for it, so the page stays as it is.
      if (window.__mwQuiet) return;
      try {
        var key = 'mrwallpapers.preload-reload';
        var now = Date.now();
        var last = Number(sessionStorage.getItem(key) || '0');
        if (now - last < 15000) return;
        sessionStorage.setItem(key, String(now));
        event.preventDefault();
        window.location.reload();
      } catch (error) {
        window.location.reload();
      }
    });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js?v=30', { scope: '/', updateViaCache: 'none' }).catch(function(){});
  } catch (error) {}
})();`;

function RootDocument() {
  return (
    <html lang="en" className="dark antialiased" data-pro-closed={import.meta.env.SSR && knownClosed() ? "" : undefined} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: STORAGE_SCRIPT + botVisitScript(PUBLIC_SEO.gaId) + PRIVATE_ADDRESS_SCRIPT + PWA_BOOT_SCRIPT }} /><script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} /><HeadContent /></head>
      <body className="min-h-dvh bg-bg text-fg">
        <AuthProvider><ThemeProvider><AnalyticsRouteTracker /><NavigationProgress /><Outlet /><ActionToastViewport /><AppUpdatePrompt /><HolidayClock />{__HOLIDAY_PREVIEW__ ? <HolidayPreviewSwitch /> : null}</ThemeProvider></AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
