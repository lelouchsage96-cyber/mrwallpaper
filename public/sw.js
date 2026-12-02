const VERSION = "mrwallpapers-v28";
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const APP_SHELL = ["/app", "/manifest.webmanifest?v=20", "/mrwallpaper-favicon-v20.ico", "/apple-touch-icon.png?v=20", "/mrwallpaper-icon-192-v20.png", "/mrwallpaper-icon-512-v20.png"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.add(new Request("/app", { cache: "reload" }));
    await Promise.allSettled(APP_SHELL.filter((url) => url !== "/app").map((url) => cache.add(new Request(url, { cache: "reload" }))));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("mrwallpapers-") && !key.startsWith(VERSION)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Pages kept for offline use. Every visited wallpaper page used to be kept
// forever; keep the most recent ones only.
const MAX_RUNTIME_PAGES = 60;

async function trimRuntimeCache(cache) {
  try {
    const keys = await cache.keys();
    const pages = keys.filter((req) => !new URL(req.url).pathname.startsWith("/assets/"));
    const excess = pages.length - MAX_RUNTIME_PAGES;
    for (let i = 0; i < excess; i += 1) await cache.delete(pages[i]);
  } catch {}
}

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
      void trimRuntimeCache(cache);
    }
    return response;
  } catch {
    return (await cache.match(request)) || (await caches.match(request)) || (request.mode === "navigate" ? await caches.match("/app") : undefined) || Response.error();
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) {
    fetch(request).then(async (response) => {
      if (!response || !response.ok) return;
      const cache = await caches.open(RUNTIME_CACHE);
      await cache.put(request, response.clone());
    }).catch(() => undefined);
    return cached;
  }
  const response = await fetch(request);
  if (response && response.ok) {
    const cache = await caches.open(RUNTIME_CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname.startsWith("/media/")) return;
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname === "/favicon.ico" || url.pathname === "/mrwallpaper-favicon-v20.ico" || url.pathname === "/apple-touch-icon.png" || url.pathname === "/icon-192.png" || url.pathname === "/icon-512.png" || url.pathname === "/mrwallpaper-icon-192-v20.png" || url.pathname === "/mrwallpaper-icon-512-v20.png" || url.pathname === "/manifest.webmanifest") {
    event.respondWith(cacheFirst(request));
  }
});
