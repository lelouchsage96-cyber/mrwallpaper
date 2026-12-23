import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";

/**
 * One address for every page. www.mrwallpaper.org served the whole site a
 * second time (Google crawled both), so it now answers with a permanent
 * redirect to the same path on mrwallpaper.org. Nothing else is touched.
 *
 * Test copies (never the live build) can try the redirect with
 * ?__wwwtest=1, because their own address has no www to strip.
 */
const wwwRedirect = createMiddleware().server(({ request, next }) => {
  const url = new URL(request.url);
  const simulated = __HOLIDAY_PREVIEW__ && url.searchParams.get("__wwwtest") === "1";
  if (url.hostname.startsWith("www.") || simulated) {
    if (simulated) url.searchParams.delete("__wwwtest");
    else url.hostname = url.hostname.slice(4);
    throw new Response(null, {
      status: 301,
      headers: { Location: url.toString(), "Cache-Control": "public, max-age=86400" },
    });
  }
  return next();
});

// Adding a start file replaces the framework's built-in protection for server
// functions, so the same CSRF check is listed here again.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [wwwRedirect, csrfMiddleware],
}));
