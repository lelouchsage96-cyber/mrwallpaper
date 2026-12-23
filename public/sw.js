const VERSION = "mrwallpapers-v30";
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const APP_SHELL = ["/app", "/manifest.webmanifest?v=21", "/mrwallpaper-favicon-v21.ico", "/apple-touch-icon.png?v=21", "/mrwallpaper-icon-192-v21.png", "/mrwallpaper-icon-512-v21.png"];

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
// Code and style files. Each site update brings new names for them.
const MAX_RUNTIME_ASSETS = 160;

async function trimRuntimeCache(cache) {
  try {
    const keys = await cache.keys();
    const isAsset = (req) => new URL(req.url).pathname.startsWith("/assets/");
    const pages = keys.filter((req) => !isAsset(req));
    const assets = keys.filter(isAsset);
    for (const [list, max] of [[pages, MAX_RUNTIME_PAGES], [assets, MAX_RUNTIME_ASSETS]]) {
      for (let i = 0; i < list.length - max; i += 1) await cache.delete(list[i]);
    }
  } catch {}
}

// Keeps a copy for offline use without holding the page back: the copy is
// written while the page already shows, and a full disk only skips the copy.
async function keepCopy(request, copy) {
  try {
    const cache = await caches.open(RUNTIME_CACHE);
    await cache.put(request, copy);
    await trimRuntimeCache(cache);
  } catch {}
}

async function networkFirst(event) {
  const request = event.request;
  try {
    const response = await fetch(request);
    if (response && response.ok) event.waitUntil(keepCopy(request, response.clone()));
    return response;
  } catch {
    return (await caches.match(request)) || (request.mode === "navigate" ? await caches.match("/app") : undefined) || Response.error();
  }
}

async function cacheFirst(event) {
  const request = event.request;
  const cached = await caches.match(request).catch(() => undefined);
  if (cached) {
    event.waitUntil(
      fetch(request).then((response) => (response && response.ok ? keepCopy(request, response) : undefined)).catch(() => undefined),
    );
    return cached;
  }
  const response = await fetch(request);
  if (response && response.ok) event.waitUntil(keepCopy(request, response.clone()));
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname.startsWith("/media/")) return;
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(event));
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname === "/favicon.ico" || url.pathname === "/mrwallpaper-favicon-v21.ico" || url.pathname === "/apple-touch-icon.png" || url.pathname === "/icon-192.png" || url.pathname === "/icon-512.png" || url.pathname === "/mrwallpaper-icon-192-v21.png" || url.pathname === "/mrwallpaper-icon-512-v21.png" || url.pathname === "/manifest.webmanifest") {
    event.respondWith(cacheFirst(event));
  }
});
